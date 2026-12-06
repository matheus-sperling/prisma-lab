// Cena 3D da landing com three.js: fumaça preta ao fundo, um feixe de luz branca (com pontos de
// luz correndo, os dados de mercado) desce até um prisma de vidro e sai em 40 raios coloridos, um
// por moeda, que acendem a fumaça. A rolagem move a câmera (setProgress); o resto anda sozinho
// enquanto a aba está visível. Este é o único arquivo que importa o three: ele só é carregado por
// import dinâmico na landing, nunca no pacote comum.
import {
  ACESFilmicToneMapping, AdditiveBlending, BoxGeometry, BufferGeometry, CanvasTexture, Color, DoubleSide,
  ExtrudeGeometry, Float32BufferAttribute, FrontSide, Group, InstancedMesh, Material, Mesh, MeshBasicMaterial,
  MeshPhysicalMaterial, Object3D, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Points, Scene, ShaderMaterial,
  Shape, SRGBColorSpace, Sprite, SpriteMaterial, Texture, Vector2, Vector3, WebGLRenderer,
} from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { PORTFOLIO } from '#shared/data/portfolio'
import {
  BEAM_ANGLE, BEAM_ENTRY, BEAM_LENGTH, BEAM_START, PRISM_DEPTH, PRISM_HEIGHT, PRISM_SIDE, QUALITY_TIERS, RAY_BASE_ANGLE,
  RAY_EXIT, RAY_LENGTH, RAY_SPREAD, STOP_COUNT,
  getAtlasLayout, getBeamParticles, getCameraPose, getFittedFov, getInitialTier, getNextTier, getPrismColor, getRayLayout,
  type QualityTier,
} from './model'
import { BEAM_FRAGMENT, FAN_FRAGMENT, LIGHT_VERTEX, SMOKE_FRAGMENT, SMOKE_VERTEX } from './shaders'

const ATLAS_CELL_PX = 128
/** Moedas viajando pelos raios: entre estas distâncias do prisma, em unidades da cena. */
const COIN_NEAR = 2.2
const COIN_FAR = 15
const FRAME_SAMPLE = 90
const FAN_SEGMENTS = 48
/** Pontos de luz do feixe por nível de qualidade (fração do particleCount do nível). */
const PARTICLE_SHARE = 0.38

const PARTICLE_COLORS = { white: new Color('#f4f6f2'), green: new Color('#c8ef94'), red: new Color('#ffb3bc') }

/** Pontos do feixe: andam na GPU (sem laço por quadro na CPU) e se apertam até virar luz perto do prisma. */
const PARTICLE_VERTEX = /* glsl */ `
uniform float uTime;
uniform float uPixelRatio;
uniform vec3 uStart;
uniform vec3 uDirection;
uniform float uLength;
attribute float aOffset;
attribute float aSpread;
attribute float aAngle;
attribute float aSize;
attribute vec3 color;
varying vec3 vColor;
varying float vFade;
void main() {
  float offset = fract(aOffset + uTime * 0.045);
  vec3 side = normalize(vec3(-uDirection.y, uDirection.x, 0.0));
  vec3 depth = vec3(0.0, 0.0, 1.0);
  float spread = aSpread * pow(1.0 - offset, 1.3);
  vec3 position = uStart + uDirection * offset * uLength + (side * sin(aAngle) * 0.6 + depth * cos(aAngle)) * spread;
  vec4 view = viewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * view;
  gl_PointSize = aSize * uPixelRatio * 46.0 / -view.z;
  vColor = color;
  vFade = smoothstep(0.0, 0.12, offset) * smoothstep(1.0, 0.9, offset);
}
`
const PARTICLE_FRAGMENT = /* glsl */ `
varying vec3 vColor;
varying float vFade;
void main() {
  float distance = length(gl_PointCoord - 0.5) * 2.0;
  float light = exp(-distance * distance * 5.0) * vFade;
  if (light < 0.01) discard;
  gl_FragColor = vec4(vColor * light, 1.0);
}
`

export interface PrismSceneOptions { onFallback: () => void; onReady: () => void; isReduced: boolean }

export class PrismScene {
  readonly canvas = document.createElement('canvas')
  private renderer: WebGLRenderer
  private scene = new Scene()
  private camera = new PerspectiveCamera(42, 1, 0.05, 120)
  private tier: QualityTier
  private prism!: Mesh
  private glass!: MeshPhysicalMaterial
  private smoke!: ShaderMaterial
  /** Materiais com uTime (fumaça, feixe, leque, pontos). */
  private animated: ShaderMaterial[] = []
  private particles!: ShaderMaterial
  private coins: Sprite[] = []
  private coinPhases: number[] = []
  private rays = getRayLayout(PORTFOLIO.length, RAY_SPREAD, RAY_BASE_ANGLE)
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
  private lightPoint = new Vector3()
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
    this.renderer = new WebGLRenderer({ canvas: this.canvas, antialias: this.tier === 'high', alpha: false, powerPreference: 'high-performance' })
    this.renderer.outputColorSpace = SRGBColorSpace
    this.renderer.toneMapping = ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.05
    this.renderer.setClearColor(0x07080a, 1)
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

  private getPixelRatio() {
    return Math.min(window.devicePixelRatio || 1, QUALITY_TIERS[this.tier].pixelRatioCap)
  }

  private applyPixelRatio() {
    this.renderer.setPixelRatio(this.getPixelRatio())
    if (this.particles) this.particles.uniforms.uPixelRatio!.value = this.getPixelRatio()
  }

  private track<T extends { dispose: () => void }>(resource: T): T {
    this.disposables.push(resource)
    return resource
  }

  private build() {
    // Ambiente só para os reflexos do vidro, bem fraco: forte demais, as faces viram placas cinza.
    const pmrem = new PMREMGenerator(this.renderer)
    const room = new RoomEnvironment()
    this.scene.environment = this.track(pmrem.fromScene(room, 0.04).texture)
    this.scene.environmentIntensity = 0.12
    room.dispose()
    pmrem.dispose()

    this.buildSmoke()
    this.buildPrism()
    this.buildBeam()
    this.buildRays()
    this.buildCoins()
  }

  /** Fumaça preta em tela cheia, opaca e no fundo: é ela que o vidro do prisma refrata. */
  private buildSmoke() {
    this.smoke = this.track(new ShaderMaterial({
      vertexShader: SMOKE_VERTEX,
      fragmentShader: SMOKE_FRAGMENT,
      uniforms: { uTime: { value: 0 }, uResolution: { value: new Vector2(1, 1) }, uLight: { value: new Vector2(0.6, 0.55) } },
      depthWrite: false,
      depthTest: false,
    }))
    const smoke = new Mesh(this.track(new PlaneGeometry(2, 2)), this.smoke)
    smoke.frustumCulled = false
    smoke.renderOrder = -1
    this.animated.push(this.smoke)
    this.scene.add(smoke)
  }

  private createGlass(tier: QualityTier): MeshPhysicalMaterial {
    const base = {
      color: new Color('#ffffff'), roughness: 0.02, metalness: 0, ior: 1.5,
      clearcoat: 1, clearcoatRoughness: 0.03, iridescence: 0.4, iridescenceIOR: 1.25, side: FrontSide,
      specularIntensity: 1, envMapIntensity: 1,
    }
    if (QUALITY_TIERS[tier].hasTransmission) {
      return new MeshPhysicalMaterial({ ...base, transmission: 1, thickness: 1.2, dispersion: tier === 'high' ? 6 : 3, attenuationColor: new Color('#eef6e4'), attenuationDistance: 10 })
    }
    // Sem refração (celular fraco ou queda de desempenho): vidro claro com reflexo e borda irisada.
    return new MeshPhysicalMaterial({ ...base, transparent: true, opacity: 0.28, depthWrite: false })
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

  /** Material de luz aditiva (feixe e leque): soma na fumaça, sem escrever profundidade. */
  private createLightMaterial(fragmentShader: string, intensity: number) {
    const material = this.track(new ShaderMaterial({
      vertexShader: LIGHT_VERTEX,
      fragmentShader,
      uniforms: { uTime: { value: 0 }, uIntensity: { value: intensity } },
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
    }))
    this.animated.push(material)
    return material
  }

  /** Feixe em dois planos cruzados ao longo do eixo, para não sumir quando visto de lado. */
  private createBeamSegment(from: Vector3, to: Vector3, width: number, intensity: number) {
    const length = from.distanceTo(to)
    const material = this.createLightMaterial(BEAM_FRAGMENT, intensity)
    const geometry = this.track(new PlaneGeometry(length, width))
    const group = new Group()
    for (const angle of [0, Math.PI / 2]) {
      const plane = new Mesh(geometry, material)
      plane.rotation.x = angle
      group.add(plane)
    }
    group.position.copy(from).add(to).multiplyScalar(0.5)
    group.rotation.z = Math.atan2(to.y - from.y, to.x - from.x)
    return group
  }

  private buildBeam() {
    const start = new Vector3(...BEAM_START)
    const entry = new Vector3(...BEAM_ENTRY)
    const exit = new Vector3(...RAY_EXIT)
    // Dentro do vidro só um filete fraco, visto de fora através das faces.
    this.scene.add(this.createBeamSegment(start, entry, 0.7, 1), this.createBeamSegment(entry, exit, 0.12, 0.45))

    const count = Math.round(QUALITY_TIERS[this.tier].particleCount * PARTICLE_SHARE)
    const particles = getBeamParticles(count, 11)
    const geometry = this.track(new BufferGeometry())
    geometry.setAttribute('position', new Float32BufferAttribute(new Float32Array(count * 3), 3))
    geometry.setAttribute('aOffset', new Float32BufferAttribute(particles.map(particle => particle.offset), 1))
    geometry.setAttribute('aSpread', new Float32BufferAttribute(particles.map(particle => particle.spread), 1))
    geometry.setAttribute('aAngle', new Float32BufferAttribute(particles.map(particle => particle.angle), 1))
    geometry.setAttribute('aSize', new Float32BufferAttribute(particles.map(particle => particle.size), 1))
    geometry.setAttribute('color', new Float32BufferAttribute(particles.flatMap(particle => PARTICLE_COLORS[particle.tone].toArray()), 3))
    this.particles = this.track(new ShaderMaterial({
      vertexShader: PARTICLE_VERTEX,
      fragmentShader: PARTICLE_FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: this.getPixelRatio() },
        uStart: { value: start },
        uDirection: { value: new Vector3(Math.cos(BEAM_ANGLE), Math.sin(BEAM_ANGLE), 0) },
        uLength: { value: BEAM_LENGTH },
      },
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
    }))
    this.animated.push(this.particles)
    const points = new Points(geometry, this.particles)
    points.frustumCulled = false
    this.scene.add(points)
  }

  /** Leque de luz colorida na fumaça (um triângulo por fatia, cor do raio) e os 40 filetes por cima. */
  private buildRays() {
    const positions: number[] = []
    const uvs: number[] = []
    const colors: number[] = []
    const fanSpread = RAY_SPREAD * 1.12
    const pointAt = (t: number) => {
      const angle = RAY_BASE_ANGLE + fanSpread / 2 - t * fanSpread
      return [RAY_EXIT[0] + Math.cos(angle) * RAY_LENGTH, RAY_EXIT[1] + Math.sin(angle) * RAY_LENGTH, 0]
    }
    for (let index = 0; index < FAN_SEGMENTS; index++) {
      const from = index / FAN_SEGMENTS
      const to = (index + 1) / FAN_SEGMENTS
      const middle = (from + to) / 2
      positions.push(...RAY_EXIT, ...pointAt(from), ...pointAt(to))
      uvs.push(0, middle, 1, from, 1, to)
      colors.push(...getPrismColor(middle), ...getPrismColor(from), ...getPrismColor(to))
    }
    const fanGeometry = this.track(new BufferGeometry())
    fanGeometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
    fanGeometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
    fanGeometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
    this.scene.add(new Mesh(fanGeometry, this.createLightMaterial(FAN_FRAGMENT, 0.55)))

    const count = this.rays.length
    const cores = new InstancedMesh(this.track(new BoxGeometry(1, 0.011, 0.011)), this.track(new MeshBasicMaterial({ toneMapped: false })), count)
    const color = new Color()
    const exit = new Vector3(...RAY_EXIT)
    this.rays.forEach((ray, index) => {
      this.dummy.position.copy(exit).addScaledVector(new Vector3(...ray.direction), RAY_LENGTH / 2)
      this.dummy.rotation.set(0, 0, ray.angle)
      this.dummy.scale.set(RAY_LENGTH, 1, 1)
      this.dummy.updateMatrix()
      cores.setMatrixAt(index, this.dummy.matrix)
      color.setRGB(...ray.color, SRGBColorSpace)
      cores.setColorAt(index, color)
    })
    this.scene.add(cores)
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
    const exit = new Vector3(...RAY_EXIT)
    this.coins.forEach((sprite, index) => {
      const ray = this.rays[index]!
      const phase = (this.coinPhases[index]! + time * 0.025) % 1
      const distance = COIN_NEAR + phase * (COIN_FAR - COIN_NEAR)
      sprite.position.copy(exit).addScaledVector(new Vector3(...ray.direction), distance)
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
    this.smoke.uniforms.uResolution!.value.set(width, height)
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
    const pose = getCameraPose(this.progress, this.camera.aspect)
    this.camera.position.set(...pose.position)
    this.camera.lookAt(...pose.target)
    this.camera.fov = getFittedFov(pose.fov, this.camera.aspect)
    this.camera.updateProjectionMatrix()
    this.prism.rotation.y = Math.sin(time * 0.35) * 0.06
    this.prism.rotation.x = Math.sin(time * 0.23) * 0.03
    for (const material of this.animated) material.uniforms.uTime!.value = time
    // A fumaça clareia onde a luz entra no prisma, acompanhando a câmera.
    this.lightPoint.set(...BEAM_ENTRY).project(this.camera)
    this.smoke.uniforms.uLight!.value.set(this.lightPoint.x * 0.5 + 0.5, this.lightPoint.y * 0.5 + 0.5)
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
      if (object instanceof Mesh || object instanceof Sprite || object instanceof Points) {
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
