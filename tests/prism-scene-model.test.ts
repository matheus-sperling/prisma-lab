import { describe, expect, it } from 'vitest'
import {
  BEAM_ENTRY, BEAM_START, CAMERA_KEYFRAMES, PRISM_COLORS, PRISM_HEIGHT, PRISM_SIDE, RAY_BASE_ANGLE, RAY_EXIT, STOP_COUNT, QUALITY_TIERS,
  getAtlasLayout, getFittedFov, getCameraPose, getInitialTier, getNextTier, getPrismColor, getRayLayout,
  getScatterGrid, getStopFromProgress, createPushState, INTRO_CAMERA_POSE, mixCameraPose, PRISM_DEPTH, stepPush, MAX_COIN_OFFSET_PX, isInsidePrism, getVisibleSpan, intersectPrism, type CameraPose, type Vector3,
} from '../app/utils/prism-scene/model'

const stopProgress = (stop: number) => stop / (STOP_COUNT - 1)

/** Projeta um ponto da cena na tela (-1..1 nos dois eixos, y para cima) com uma câmera pinhole. */
function project(point: Vector3, pose: CameraPose, aspect: number) {
  const subtract = (a: Vector3, b: Vector3): Vector3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
  const dot = (a: Vector3, b: Vector3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  const normalize = (a: Vector3): Vector3 => { const length = Math.hypot(...a); return [a[0] / length, a[1] / length, a[2] / length] }
  const cross = (a: Vector3, b: Vector3): Vector3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
  const forward = normalize(subtract(pose.target, pose.position))
  const right = normalize(cross(forward, [0, 1, 0]))
  const up = cross(right, forward)
  const offset = subtract(point, pose.position)
  const depth = dot(offset, forward)
  const halfHeight = Math.tan(getFittedFov(pose.fov, aspect) * Math.PI / 360)
  return { x: dot(offset, right) / depth / (halfHeight * aspect), y: dot(offset, up) / depth / halfHeight, depth }
}

const PRISM_POINTS: Vector3[] = [[0, PRISM_HEIGHT * 2 / 3, 0], [-PRISM_SIDE / 2, -PRISM_HEIGHT / 3, 0], [PRISM_SIDE / 2, -PRISM_HEIGHT / 3, 0]]
const ASPECTS = { portrait: 9 / 19.5, landscape: 16 / 10, wide: 21 / 9 }

describe('modelo da cena do prisma', () => {
  it('liga cada trecho da rolagem a uma parada, inclusive as pontas', () => {
    expect(getStopFromProgress(0)).toBe(0)
    expect(getStopFromProgress(1)).toBe(STOP_COUNT - 1)
    expect(getStopFromProgress(stopProgress(3) + .01)).toBe(3)
    expect(getStopFromProgress(-2)).toBe(0)
    expect(getStopFromProgress(7)).toBe(STOP_COUNT - 1)
  })

  it('para a câmera exatamente em cada quadro-chave', () => {
    expect(CAMERA_KEYFRAMES).toHaveLength(STOP_COUNT)
    CAMERA_KEYFRAMES.forEach((keyframe, stop) => {
      const pose = getCameraPose(stopProgress(stop))
      pose.position.forEach((value, axis) => expect(value).toBeCloseTo(keyframe.position[axis]!))
      pose.target.forEach((value, axis) => expect(value).toBeCloseTo(keyframe.target[axis]!))
      expect(pose.fov).toBeCloseTo(keyframe.fov)
    })
  })

  it('anda sem saltos entre as paradas', () => {
    for (let p = 0; p < 1; p += .001) {
      const a = getCameraPose(p).position
      const b = getCameraPose(p + .001).position
      expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])).toBeLessThan(.2)
    }
  })

  it('segura a câmera nas pontas quando a rolagem passa do limite', () => {
    expect(getCameraPose(-1)).toEqual(getCameraPose(0))
    expect(getCameraPose(2)).toEqual(getCameraPose(1))
    expect(getCameraPose(Number.NaN)).toEqual(getCameraPose(0))
  })

  it('contorna o prisma sem nunca entrar no vidro', () => {
    for (const aspect of Object.values(ASPECTS)) {
      for (let p = 0; p <= 1; p += .002) {
        const [x, y, z] = getCameraPose(p, aspect).position
        // Margem: o vidro visto de muito perto vira faces chapadas, então a câmera fica longe das paredes.
        expect(isInsidePrism([x / 1.35, (y - PRISM_HEIGHT / 6) / 1.35 + PRISM_HEIGHT / 6, z / 1.6]), `p=${p.toFixed(3)}, proporção ${aspect.toFixed(2)}`).toBe(false)
      }
    }
  })

  it('mantém o prisma inteiro no quadro na abertura e na autoria, em qualquer tela', () => {
    for (const stop of [0, 5]) {
      for (const aspect of Object.values(ASPECTS)) {
        const pose = getCameraPose(stopProgress(stop), aspect)
        const label = `parada ${stop}, proporção ${aspect.toFixed(2)}`
        for (const point of PRISM_POINTS) {
          const { x, y, depth } = project(point, pose, aspect)
          expect(depth, label).toBeGreaterThan(0)
          expect(Math.abs(x), label).toBeLessThan(.92)
          // Margem de cima para a barra superior.
          expect(y, label).toBeLessThan(.8)
          expect(y, label).toBeGreaterThan(-.92)
        }
      }
    }
  })

  it('deixa o lado do texto livre na abertura: o prisma à direita em paisagem e em cima na tela em pé', () => {
    const center: Vector3 = [0, 0, 0]
    expect(project(center, getCameraPose(0, ASPECTS.landscape), ASPECTS.landscape).x).toBeGreaterThan(.15)
    expect(project(center, getCameraPose(0, ASPECTS.wide), ASPECTS.wide).x).toBeGreaterThan(.15)
    expect(project(center, getCameraPose(0, ASPECTS.portrait), ASPECTS.portrait).y).toBeGreaterThan(.1)
  })

  it('traz o feixe do alto à esquerda até a face esquerda do prisma', () => {
    expect(BEAM_START[0]).toBeLessThan(BEAM_ENTRY[0])
    expect(BEAM_START[1]).toBeGreaterThan(BEAM_ENTRY[1])
    expect(BEAM_ENTRY[0]).toBeLessThan(0)
    expect(RAY_EXIT[0]).toBeGreaterThan(0)
    expect(RAY_BASE_ANGLE).toBeLessThan(0)
  })

  it('abre um raio por moeda, em leque simétrico e em ordem', () => {
    const rays = getRayLayout(40, .6, -.2)
    expect(rays).toHaveLength(40)
    expect(rays[0]!.angle).toBeCloseTo(.1)
    expect(rays[39]!.angle).toBeCloseTo(-.5)
    for (let i = 1; i < rays.length; i++) expect(rays[i]!.angle).toBeLessThan(rays[i - 1]!.angle)
    for (const ray of rays) expect(Math.hypot(...ray.direction)).toBeCloseTo(1)
  })

  it('pinta o espectro com as cores do prisma da marca', () => {
    const toHex = (color: [number, number, number]) => `#${color.map(value => Math.round(value * 255).toString(16).padStart(2, '0')).join('')}`
    expect(toHex(getPrismColor(0))).toBe(PRISM_COLORS[0])
    expect(toHex(getPrismColor(1))).toBe(PRISM_COLORS[PRISM_COLORS.length - 1])
    expect(toHex(getPrismColor(-1))).toBe(PRISM_COLORS[0])
  })

  it('arruma os ícones das moedas numa textura só, sem sobrepor', () => {
    const atlas = getAtlasLayout(40)
    expect(atlas.cells).toHaveLength(40)
    expect(atlas.columns * atlas.rows).toBeGreaterThanOrEqual(40)
    const keys = new Set(atlas.cells.map(cell => `${cell.u},${cell.v}`))
    expect(keys.size).toBe(40)
    for (const cell of atlas.cells) {
      expect(cell.u).toBeGreaterThanOrEqual(0)
      expect(cell.v).toBeGreaterThanOrEqual(0)
      expect(cell.u + cell.size).toBeLessThanOrEqual(1 + 1e-9)
      expect(cell.v + cell.size).toBeLessThanOrEqual(1 + 1e-9)
    }
  })

  it('começa no celular sem a superfície líquida animada e nunca volta a subir de qualidade', () => {
    expect(getInitialTier({ isMobile: true, cpuCount: 8 })).not.toBe('high')
    expect(getInitialTier({ isMobile: false, cpuCount: 8 })).toBe('high')
    expect(QUALITY_TIERS.low.hasLiquidSurface).toBe(false)
    expect(QUALITY_TIERS.high.hasLiquidSurface).toBe(true)
    expect(getNextTier('high', 40)).toBe('medium')
    expect(getNextTier('medium', 40)).toBe('low')
    expect(getNextTier('low', 40)).toBe('low')
    expect(getNextTier('medium', 8)).toBe('medium')
  })

  it('abre o campo de visão na tela em pé para o prisma não sair dos lados', () => {
    expect(getFittedFov(45, 16 / 9)).toBe(45)
    const portrait = getFittedFov(45, 9 / 19.5)
    expect(portrait).toBeGreaterThan(45)
    expect(portrait).toBeLessThanOrEqual(90)
  })
})

describe('grade dos glifos que o cursor sopra', () => {
  it('cobre o buffer inteiro com uma partícula por célula', () => {
    expect(getScatterGrid(1920, 1080, 14)).toEqual({ columns: 138, rows: 78, count: 138 * 78 })
  })

  it('nunca fica vazia nem divide por zero', () => {
    expect(getScatterGrid(0, 0, 0)).toEqual({ columns: 1, rows: 1, count: 1 })
  })
})


describe('fichas empurradas pelo cursor', () => {
  const input = { homeX: 500, homeY: 300, pointerX: 470, pointerY: 300, pointerVelocityX: 2000, pointerVelocityY: 0, seed: 0.5 }

  it('o cursor passando empurra a ficha no sentido do movimento', () => {
    const state = createPushState()
    for (let frame = 0; frame < 6; frame++) stepPush(state, input, 1 / 60)
    expect(state.x).toBeGreaterThan(5)
    expect(Math.abs(state.y)).toBeLessThan(1)
  })

  it('cursor parado ou longe não empurra', () => {
    expect(stepPush(createPushState(), { ...input, pointerVelocityX: 0 }, 1 / 60)).toEqual(createPushState())
    expect(stepPush(createPushState(), { ...input, pointerX: 0 }, 1 / 60)).toEqual(createPushState())
  })

  it('depois do empurrão a ficha volta ao lugar, sem passar do limite', () => {
    const state = createPushState()
    for (let frame = 0; frame < 30; frame++) {
      stepPush(state, { ...input, pointerVelocityX: 4000 }, 1 / 60)
      expect(Math.hypot(state.x, state.y)).toBeLessThanOrEqual(MAX_COIN_OFFSET_PX + 1e-6)
    }
    for (let frame = 0; frame < 300; frame++) stepPush(state, { ...input, pointerVelocityX: 0, pointerX: -1000 }, 1 / 60)
    expect(Math.hypot(state.x, state.y)).toBeLessThan(1)
  })
})

describe('abertura: o prisma em ASCII reto no centro', () => {
  it('olha o prisma de frente, centrado na tela: câmera e alvo no eixo do vidro, na metade da altura dele', () => {
    const middle = PRISM_HEIGHT / 6
    expect(INTRO_CAMERA_POSE.position[0]).toBe(0)
    expect(INTRO_CAMERA_POSE.target).toEqual([0, middle, 0])
    expect(INTRO_CAMERA_POSE.position[1]).toBe(middle)
    expect(INTRO_CAMERA_POSE.position[2]).toBeGreaterThan(PRISM_DEPTH)
  })

  it('cabe inteiro e grande na tela, em pé ou deitada, com o centro no meio', () => {
    for (const aspect of Object.values(ASPECTS)) {
      const points = PRISM_POINTS.map(point => project(point, INTRO_CAMERA_POSE, aspect))
      for (const point of points) {
        expect(Math.abs(point.x)).toBeLessThan(0.9)
        expect(Math.abs(point.y)).toBeLessThan(0.9)
      }
      const top = Math.max(...points.map(point => point.y))
      const bottom = Math.min(...points.map(point => point.y))
      expect(top + bottom).toBeCloseTo(0, 5)
      expect(top - bottom).toBeGreaterThan(0.25)
    }
  })

  it('vai da pose de frente (0) até a pose da rolagem (1) sem pular', () => {
    const scroll = getCameraPose(0, 16 / 10)
    expect(mixCameraPose(INTRO_CAMERA_POSE, scroll, 0)).toEqual(INTRO_CAMERA_POSE)
    expect(mixCameraPose(INTRO_CAMERA_POSE, scroll, 1)).toEqual(scroll)
    const half = mixCameraPose(INTRO_CAMERA_POSE, scroll, 0.5)
    expect(half.fov).toBeCloseTo((INTRO_CAMERA_POSE.fov + scroll.fov) / 2)
    expect(half.position[0]).toBeCloseTo(scroll.position[0] / 2)
  })
})

describe('feixe: só o trecho na frente da câmera vai para a tela', () => {
  it('trecho todo na frente fica inteiro', () => {
    expect(getVisibleSpan(10, 4, 0.2)).toEqual({ from: 0, to: 1 })
  })

  it('trecho todo atrás da câmera some, em vez de aparecer espelhado na tela', () => {
    expect(getVisibleSpan(-3, -1, 0.2)).toBeNull()
    expect(getVisibleSpan(0.1, 0.15, 0.2)).toBeNull()
  })

  it('com uma ponta atrás, corta no plano da frente e guarda o lado visível', () => {
    const startBehind = getVisibleSpan(-4, 6, 0.2)!
    expect(startBehind.to).toBe(1)
    expect(startBehind.from).toBeCloseTo(0.42)
    const endBehind = getVisibleSpan(6, -4, 0.2)!
    expect(endBehind.from).toBe(0)
    expect(endBehind.to).toBeCloseTo(0.58)
  })

  it('nas paradas das moedas, com o prisma atrás da câmera, o feixe não aparece', () => {
    const along = (from: Vector3, to: Vector3, amount: number): Vector3 => [from[0] + (to[0] - from[0]) * amount, from[1] + (to[1] - from[1]) * amount, 0]
    const end = along(BEAM_START, BEAM_ENTRY, 1.05)
    const depth = (point: Vector3, pose: CameraPose) => {
      const forward = [pose.target[0] - pose.position[0], pose.target[1] - pose.position[1], pose.target[2] - pose.position[2]]
      const length = Math.hypot(...forward)
      return ((point[0] - pose.position[0]) * forward[0]! + (point[1] - pose.position[1]) * forward[1]! + (point[2] - pose.position[2]) * forward[2]!) / length
    }
    for (const progress of [0.417, 0.5, 0.6]) {
      const pose = getCameraPose(progress, 1235 / 931)
      expect(getVisibleSpan(depth(BEAM_START, pose), depth(end, pose), 0.2)).toBeNull()
    }
  })
})

describe('intersectPrism', () => {
  it('raio de frente bate na face da frente, na metade da profundidade antes do centro', () => {
    const hit = intersectPrism([0, 0, 10], [0, 0, -1])!
    expect(hit.distance).toBeCloseTo(10 - PRISM_DEPTH / 2)
    expect(hit.normal).toEqual([0, 0, 1])
  })

  it('raio vindo da esquerda na altura da entrada bate na face esquerda, no ponto de entrada do feixe', () => {
    const hit = intersectPrism([-10, BEAM_ENTRY[1], 0], [1, 0, 0])!
    expect(hit.distance).toBeCloseTo(10 + BEAM_ENTRY[0])
    const length = Math.hypot(PRISM_HEIGHT, PRISM_SIDE / 2)
    expect(hit.normal[0]).toBeCloseTo(-PRISM_HEIGHT / length)
    expect(hit.normal[1]).toBeCloseTo(PRISM_SIDE / 2 / length)
    expect(hit.normal[2]).toBeCloseTo(0)
  })

  it('raio que passa acima do vértice, para longe ou que nasce dentro do vidro não acerta', () => {
    expect(intersectPrism([0, 5, 10], [0, 0, -1])).toBeNull()
    expect(intersectPrism([0, 0, 10], [0, 0, 1])).toBeNull()
    expect(intersectPrism([0, 0, 0], [1, 0, 0])).toBeNull()
  })
})
