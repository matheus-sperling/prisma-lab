// Cena 3D da landing com three.js: um feixe branco de mercado (com candles correndo) entra num
// prisma de vidro e sai em 40 raios coloridos, um por moeda. A rolagem move a câmera
// (setProgress); o resto anda sozinho enquanto a aba está visível. Este é o único arquivo que
// importa o three: ele só é carregado por import dinâmico na landing, nunca no pacote comum.
import {
  ACESFilmicToneMapping, AdditiveBlending, BoxGeometry, CanvasTexture, Color, CylinderGeometry, FrontSide,
  ExtrudeGeometry, Group, InstancedMesh, Material, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, Object3D,
  PerspectiveCamera, PlaneGeometry, PMREMGenerator, Scene, Shape, SRGBColorSpace, Sprite, SpriteMaterial,
  Texture, Vector3, WebGLRenderer,
} from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { PORTFOLIO } from '#shared/data/portfolio'
import {
  BEAM_START_X, PRISM_DEPTH, PRISM_HEIGHT, PRISM_SIDE, QUALITY_TIERS, RAY_LENGTH, STOP_COUNT,
  getAtlasLayout, getBeamCandles, getCameraPose, getFittedFov, getInitialTier, getNextTier, getRayLayout,
  type QualityTier,
} from './model'

const RAY_SPREAD = 0.55
const BEAM_CANDLE_COUNT = 140
const ATLAS_CELL_PX = 128
/** Moedas viajando pelos raios: entre estas distâncias do prisma, em unidades da cena. */
const COIN_NEAR = 2.2
const COIN_FAR = 15
const FRAME_SAMPLE = 90

/** Ponto em que o feixe toca a face esquerda do prisma e em que o espectro sai pela direita. */
const ENTRY_X = -PRISM_SIDE / 3
const EXIT = new Vector3(PRISM_SIDE / 3, 0, 0)

export interface PrismSceneOptions { onFallback: () => void; onReady: () => void; isReduced: boolean }

export class PrismScene {
  readonly canvas = document.createElement('canvas')
  private renderer: WebGLRenderer
  private scene = new Scene()
  private camera = new PerspectiveCamera(42, 1, 0.05, 120)
  private tier: QualityTier
  private prism!: Mesh
  private glass!: MeshPhysicalMaterial
  private candles!: InstancedMesh
  private coins: Sprite[] = []
  private coinPhases: number[] = []
  private rays = getRayLayout(PORTFOLIO.length, RAY_SPREAD)
  private beamCandles = getBeamCandles(BEAM_CANDLE_COUNT, 11)
  private progress = 0
  private isReduced: boolean
  private isVisible = !document.hidden
  private isPaused = false
  private frame = 0
  private startTime = performance.now()
  private lastFrameTime = 0
  private frameTimes: number[] = []
  private needsRender = true
  private observer?: ResizeObserver
  private disposables: { dispose: () => void }[] = []
  private dummy = new Object3D()
  private glowTexture?: CanvasTexture
  private onFallback: () => void
  private onReady: () => void

  constructor({ onFallback, onReady, isReduced }: PrismSceneOptions) {
    this.onFallback = onFallback
    this.onReady = onReady
    this.isReduced = isReduced
    const isMobile = matchMedia('(pointer: coarse)').matches
    this.tier = getInitialTier({ isMobile, cpuCount: navigator.hardwareConcurrency ?? 4 })
    this.canvas.className = 'prism-scene'
    this.canvas.setAttribute('aria-hidden', 'true')
    this.renderer = new WebGLRenderer({ canvas: this.canvas, antialias: this.tier === 'high', alpha: true, powerPreference: 'high-performance' })
    this.renderer.outputColorSpace = SRGBColorSpace
    this.renderer.toneMapping = ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.05
    this.renderer.setClearColor(0x000000, 0)
    this.applyPixelRatio()
    this.canvas.addEventListener('webglcontextlost', this.handleContextLost)
    document.addEventListener('visibilitychange', this.handleVisibility)
    this.build()
  }

  private handleContextLost = (event: Event) => {
    event.preventDefault()
    this.onFallback()
  }

  private handleVisibility = () => {
    this.isVisible = !document.hidden
    if (this.isVisible) this.requestFrame()
  }

  private applyPixelRatio() {
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, QUALITY_TIERS[this.tier].pixelRatioCap))
  }

  private track<T extends { dispose: () => void }>(resource: T): T {
    this.disposables.push(resource)
    return resource
  }

  private build() {
    const pmrem = new PMREMGenerator(this.renderer)
    const room = new RoomEnvironment()
    this.scene.environment = this.track(pmrem.fromScene(room, 0.04).texture)
    this.scene.environmentIntensity = 0.2
    room.dispose()
    pmrem.dispose()

    this.buildBackdrop()
    this.buildPrism()
    this.buildBeam()
    this.buildRays()
    this.buildCoins()
  }

  /** Parede de candles bem apagada atrás do prisma: é ela que o vidro entorta e separa em cores. */
  private buildBackdrop() {
    const canvas = document.createElement('canvas')
    canvas.width = 2048
    canvas.height = 512
    const context = canvas.getContext('2d')!
    context.fillStyle = '#07080a'
    context.fillRect(0, 0, canvas.width, canvas.height)
    const candles = getBeamCandles(170, 3)
    let level = 256
    candles.forEach((candle, index) => {
      const x = 8 + index * 12
      const body = candle.height * 46
      level = Math.min(420, Math.max(90, level + (candle.isRising ? -1 : 1) * body * 0.6))
      context.fillStyle = candle.isRising ? 'rgba(182,230,106,.13)' : 'rgba(255,154,166,.1)'
      context.fillRect(x + 4, level - body * 0.9, 1, body * 1.8)
      context.fillRect(x, level - body / 2, 9, body)
    })
    const texture = this.track(new CanvasTexture(canvas))
    texture.colorSpace = SRGBColorSpace
    const wall = new Mesh(this.track(new PlaneGeometry(80, 20)), this.track(new MeshBasicMaterial({ map: texture, toneMapped: false })))
    wall.position.set(4, -1, -12)
    this.scene.add(wall)
  }

  /** Textura de brilho: forte no centro e sumindo para as bordas, para os planos aditivos não virarem faixas. */
  private getGlowTexture(): CanvasTexture {
    if (this.glowTexture) return this.glowTexture
    const canvas = document.createElement('canvas')
    canvas.width = 4
    canvas.height = 128
    const context = canvas.getContext('2d')!
    const gradient = context.createLinearGradient(0, 0, 0, 128)
    gradient.addColorStop(0, 'rgba(255,255,255,0)')
    gradient.addColorStop(0.5, 'rgba(255,255,255,1)')
    gradient.addColorStop(1, 'rgba(255,255,255,0)')
    context.fillStyle = gradient
    context.fillRect(0, 0, 4, 128)
    this.glowTexture = this.track(new CanvasTexture(canvas))
    return this.glowTexture
  }

  private createGlass(tier: QualityTier): MeshPhysicalMaterial {
    const base = {
      color: new Color('#ffffff'), roughness: 0.015, metalness: 0, ior: 1.5,
      clearcoat: 1, clearcoatRoughness: 0.04, iridescence: 0.35, iridescenceIOR: 1.25, side: FrontSide,
      specularIntensity: 1, envMapIntensity: 1,
    }
    if (QUALITY_TIERS[tier].hasTransmission) {
      return new MeshPhysicalMaterial({ ...base, transmission: 1, thickness: 1.1, dispersion: tier === 'high' ? 6 : 3, attenuationColor: new Color('#e6f7d2'), attenuationDistance: 8 })
    }
    // Sem refração (celular fraco ou queda de desempenho): vidro claro com reflexo e borda irisada.
    return new MeshPhysicalMaterial({ ...base, transparent: true, opacity: 0.32, depthWrite: false })
  }

  private buildPrism() {
    const shape = new Shape()
    shape.moveTo(0, PRISM_HEIGHT * 2 / 3)
    shape.lineTo(PRISM_SIDE / 2, -PRISM_HEIGHT / 3)
    shape.lineTo(-PRISM_SIDE / 2, -PRISM_HEIGHT / 3)
    shape.closePath()
    const bevel = 0.07
    const geometry = this.track(new ExtrudeGeometry(shape, { depth: PRISM_DEPTH - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 4, curveSegments: 1 }))
    geometry.translate(0, 0, -(PRISM_DEPTH - bevel * 2) / 2)
    geometry.computeVertexNormals()
    this.glass = this.createGlass(this.tier)
    this.prism = new Mesh(geometry, this.glass)
    this.scene.add(this.prism)
  }

  private buildBeam() {
    const length = ENTRY_X - BEAM_START_X
    const core = new Mesh(this.track(new CylinderGeometry(0.022, 0.022, length, 8, 1, true)), this.track(new MeshBasicMaterial({ color: '#ffffff', toneMapped: false })))
    core.rotation.z = Math.PI / 2
    core.position.set(BEAM_START_X + length / 2, 0, 0)
    // Dentro do vidro o feixe segue fino até a face de saída.
    const inner = new Mesh(this.track(new CylinderGeometry(0.012, 0.012, EXIT.x - ENTRY_X, 6, 1, true)), this.track(new MeshBasicMaterial({ color: '#f4f8ef', toneMapped: false })))
    inner.rotation.z = Math.PI / 2
    inner.position.set((ENTRY_X + EXIT.x) / 2, 0, 0)
    const glow = new Mesh(this.track(new PlaneGeometry(length, 0.36)), this.track(new MeshBasicMaterial({ map: this.getGlowTexture(), color: '#ffffff', transparent: true, opacity: 0.35, blending: AdditiveBlending, depthWrite: false, toneMapped: false })))
    glow.position.copy(core.position)
    this.scene.add(core, inner, glow)

    // Candles correndo junto do feixe, verdes e vermelhos, como um gráfico que vira luz.
    this.candles = new InstancedMesh(this.track(new BoxGeometry(0.045, 1, 0.045)), this.track(new MeshBasicMaterial({ toneMapped: false })), BEAM_CANDLE_COUNT)
    const rising = new Color('#b6e66a')
    const falling = new Color('#ff9aa6')
    this.beamCandles.forEach((candle, index) => this.candles.setColorAt(index, candle.isRising ? rising : falling))
    this.scene.add(this.candles)
    this.placeCandles(0)
  }

  private placeCandles(time: number) {
    const length = ENTRY_X - BEAM_START_X
    this.beamCandles.forEach((candle, index) => {
      const offset = (candle.offset + time * 0.035) % 1
      // Espalhados em volta do feixe longe do prisma, apertando até virarem só luz perto dele.
      const spread = (1 - offset) * 0.9
      const angle = index * 2.399
      const scale = candle.height * 0.38 * (1 - offset * 0.8)
      this.dummy.position.set(BEAM_START_X + offset * length, Math.sin(angle) * spread * 0.55, Math.cos(angle) * spread)
      this.dummy.scale.set(1, scale, 1)
      this.dummy.updateMatrix()
      this.candles.setMatrixAt(index, this.dummy.matrix)
    })
    this.candles.instanceMatrix.needsUpdate = true
  }

  private buildRays() {
    const count = this.rays.length
    const cores = new InstancedMesh(this.track(new BoxGeometry(1, 0.016, 0.016)), this.track(new MeshBasicMaterial({ toneMapped: false })), count)
    const glows = new InstancedMesh(this.track(new PlaneGeometry(1, 0.2)), this.track(new MeshBasicMaterial({ map: this.getGlowTexture(), transparent: true, opacity: 0.3, blending: AdditiveBlending, depthWrite: false, toneMapped: false })), count)
    const color = new Color()
    this.rays.forEach((ray, index) => {
      this.dummy.position.copy(EXIT).addScaledVector(new Vector3(...ray.direction), RAY_LENGTH / 2)
      this.dummy.rotation.set(0, 0, ray.angle)
      this.dummy.scale.set(RAY_LENGTH, 1, 1)
      this.dummy.updateMatrix()
      cores.setMatrixAt(index, this.dummy.matrix)
      glows.setMatrixAt(index, this.dummy.matrix)
      color.setRGB(...ray.color, SRGBColorSpace)
      cores.setColorAt(index, color)
      glows.setColorAt(index, color)
    })
    this.scene.add(cores, glows)
  }

  /** Um ícone por moeda viajando no seu raio. Os ícones vêm de /coins num atlas só. */
  private buildCoins() {
    const layout = getAtlasLayout(PORTFOLIO.length)
    const atlas = document.createElement('canvas')
    atlas.width = atlas.height = Math.max(layout.columns, layout.rows) * ATLAS_CELL_PX
    const context = atlas.getContext('2d')!
    const texture = this.track(new CanvasTexture(atlas))
    texture.colorSpace = SRGBColorSpace
    const group = new Group()
    const maps: Texture[] = []
    PORTFOLIO.forEach((coin, index) => {
      const cell = layout.cells[index]!
      const image = new Image()
      image.decoding = 'async'
      image.onload = () => {
        const size = cell.size * atlas.width
        const x = cell.u * atlas.width
        const y = cell.v * atlas.height
        context.save()
        context.beginPath()
        context.arc(x + size / 2, y + size / 2, size / 2 - 4, 0, Math.PI * 2)
        context.clip()
        context.drawImage(image, x + 4, y + 4, size - 8, size - 8)
        context.restore()
        // Os recortes são clones da mesma textura: cada um precisa saber que a imagem mudou.
        for (const map of maps) map.needsUpdate = true
        this.needsRender = true
      }
      image.src = `/coins/${coin.asset.toLowerCase()}.webp`
      // Cada sprite usa a mesma imagem com um recorte próprio (o clone não copia os pixels).
      const map = this.track(texture.clone())
      map.repeat.set(cell.size, cell.size)
      map.offset.set(cell.u, 1 - cell.v - cell.size)
      maps.push(map)
      const sprite = new Sprite(this.track(new SpriteMaterial({ map, transparent: true, opacity: 0, depthWrite: false, toneMapped: false })))
      sprite.scale.setScalar(0.42)
      this.coins.push(sprite)
      this.coinPhases.push((index * 0.618) % 1)
      group.add(sprite)
    })
    this.scene.add(group)
  }

  private placeCoins(time: number) {
    // As moedas aparecem quando a câmera chega ao espectro e somem antes da autoria.
    const stop = this.progress * (STOP_COUNT - 1)
    const visibility = Math.max(0, Math.min(1, stop - 2.2, 4.8 - stop))
    this.coins.forEach((sprite, index) => {
      const ray = this.rays[index]!
      const phase = (this.coinPhases[index]! + time * 0.025) % 1
      const distance = COIN_NEAR + phase * (COIN_FAR - COIN_NEAR)
      sprite.position.copy(EXIT).addScaledVector(new Vector3(...ray.direction), distance)
      sprite.position.y += 0.18
      // Nasce e morre em fade nas pontas do raio.
      const edge = Math.min(1, phase * 6, (1 - phase) * 6)
      sprite.material.opacity = visibility * edge
      sprite.visible = sprite.material.opacity > 0.01
    })
  }

  attach(host: HTMLElement) {
    host.append(this.canvas)
    this.observer = new ResizeObserver(() => this.resize(host))
    this.observer.observe(host)
    this.resize(host)
    this.requestFrame()
    return this
  }

  private resize(host: HTMLElement) {
    const width = Math.max(1, host.clientWidth)
    const height = Math.max(1, host.clientHeight)
    this.renderer.setSize(width, height, false)
    this.camera.aspect = width / height
    this.needsRender = true
    this.requestFrame()
  }

  setProgress(progress: number) {
    if (progress === this.progress) return
    this.progress = progress
    this.needsRender = true
    this.requestFrame()
  }

  setReduced(isReduced: boolean) {
    this.isReduced = isReduced
    this.needsRender = true
    this.requestFrame()
  }

  /** Pausa quando a cena some por trás da tela de login no fim da landing. */
  setPaused(isPaused: boolean) {
    this.isPaused = isPaused
    if (isPaused) {
      cancelAnimationFrame(this.frame)
      this.frame = 0
    }
    else {
      this.needsRender = true
      this.requestFrame()
    }
  }

  private requestFrame() {
    if (!this.frame && this.isVisible && !this.isPaused) this.frame = requestAnimationFrame(this.render)
  }

  private render = (now: number) => {
    this.frame = 0
    // Com "reduzir movimento" nada anda sozinho: a cena só redesenha quando a parada muda.
    const isAnimated = !this.isReduced
    if (!isAnimated && !this.needsRender) return
    const time = isAnimated ? (now - this.startTime) / 1000 : 0
    const pose = getCameraPose(this.progress)
    this.camera.position.set(...pose.position)
    this.camera.lookAt(...pose.target)
    this.camera.fov = getFittedFov(pose.fov, this.camera.aspect)
    this.camera.updateProjectionMatrix()
    this.prism.rotation.y = Math.sin(time * 0.35) * 0.06
    this.prism.rotation.x = Math.sin(time * 0.23) * 0.03
    this.placeCandles(time)
    this.placeCoins(time)
    this.renderer.render(this.scene, this.camera)
    if (this.canvas.dataset.ready === undefined) {
      this.canvas.dataset.ready = ''
      this.onReady()
    }
    this.needsRender = false
    if (isAnimated) this.measure(now)
    if (isAnimated) this.requestFrame()
  }

  /** Mede a média dos quadros e desce de qualidade se a máquina não acompanhar. */
  private measure(now: number) {
    if (this.lastFrameTime) this.frameTimes.push(now - this.lastFrameTime)
    this.lastFrameTime = now
    if (this.frameTimes.length < FRAME_SAMPLE) return
    const average = this.frameTimes.reduce((sum, value) => sum + value, 0) / this.frameTimes.length
    this.frameTimes = []
    const next = getNextTier(this.tier, average)
    if (next === this.tier) return
    const hadTransmission = QUALITY_TIERS[this.tier].hasTransmission
    this.tier = next
    this.applyPixelRatio()
    if (hadTransmission !== QUALITY_TIERS[next].hasTransmission || next === 'medium') {
      this.glass.dispose()
      this.glass = this.createGlass(next)
      this.prism.material = this.glass
    }
  }

  discard() {
    cancelAnimationFrame(this.frame)
    this.frame = 0
    this.observer?.disconnect()
    document.removeEventListener('visibilitychange', this.handleVisibility)
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost)
    this.scene.traverse((object) => {
      if (object instanceof Mesh || object instanceof Sprite) {
        object.geometry?.dispose()
        const materials: Material[] = Array.isArray(object.material) ? object.material : [object.material]
        for (const material of materials) {
          const map = (material as Material & { map?: Texture | null }).map
          map?.dispose()
          material.dispose()
        }
      }
    })
    for (const resource of this.disposables) resource.dispose()
    this.disposables = []
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    this.canvas.remove()
  }
}
