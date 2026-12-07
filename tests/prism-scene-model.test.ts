import { describe, expect, it } from 'vitest'
import {
  BEAM_ANGLE, BEAM_ENTRY, BEAM_LENGTH, BEAM_START, CAMERA_KEYFRAMES, EXIT_FACE_V_OFFSET, PRISM_COLORS, PRISM_HEIGHT, PRISM_SIDE, RAY_BASE_ANGLE, RAY_EXIT, RAY_EXIT_RATIO, STOP_COUNT, QUALITY_TIERS,
  getBeamWorldDistance, getFittedFov, getCameraPose, getEntryFaceContact, getEntryFaceVisibility, getExitFaceContact, getExitFaceVisibility, getInitialTier, getNextTier, getPrismColor, getRayLayout,
  getScatterGrid, getStopAnchor, getStopFromProgress, STOP_ANCHORS, INTRO_CAMERA_POSE, mixCameraPose, PRISM_DEPTH, isInsidePrism, getVisibleSpan, getRayMarket, composeCandleTexels, CANDLE_SLOTS,
  MAX_RAY_LABELS, composeRayLabelLayout, type CameraPose, type RayLabelCandidate, type RayLabelPlacement, type Vector3,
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

  it('passa ao lado do prisma com folga entre as regras e o espectro, sem rasante no vidro', () => {
    for (const aspect of Object.values(ASPECTS)) {
      for (let p = stopProgress(2); p <= stopProgress(3); p += .001) {
        const [x, y, z] = getCameraPose(p, aspect).position
        // Prisma 2× maior: de perto, os glifos do metal enchem a tela e parece que a câmera o atravessa.
        expect(isInsidePrism([x / 2, (y - PRISM_HEIGHT / 6) / 2 + PRISM_HEIGHT / 6, z / 2]), `p=${p.toFixed(3)}, proporção ${aspect.toFixed(2)}`).toBe(false)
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

describe('feixe: distância no mundo sem aceleração na rolagem', () => {
  const beamDirection: Vector3 = [Math.cos(BEAM_ANGLE), Math.sin(BEAM_ANGLE), 0]
  const totalLength = BEAM_LENGTH + 0.9
  const pointAt = (distance: number): Vector3 => [
    BEAM_START[0] + beamDirection[0] * distance,
    BEAM_START[1] + beamDirection[1] * distance,
    0,
  ]

  it('devolve as pontas exatas em progresso 0 e 1 e segura valores fora do intervalo', () => {
    expect(getBeamWorldDistance(0, 4, 18, 2, 10)).toBeCloseTo(4, 6)
    expect(getBeamWorldDistance(1, 4, 18, 2, 10)).toBeCloseTo(18, 6)
    expect(getBeamWorldDistance(-0.5, 4, 18, 2, 10)).toBeCloseTo(4, 6)
    expect(getBeamWorldDistance(1.5, 4, 18, 2, 10)).toBeCloseTo(18, 6)
  })

  it('recupera a distância 3D exata do pulso ao longo do feixe em qualquer parada da rolagem', () => {
    const aspect = 16 / 10
    const sampleDistances = [12, 15, 17, BEAM_LENGTH]
    for (const stop of [0, 0.4, 0.6, 1.0, 1.4, 1.6, 2.0]) {
      const pose = getCameraPose(stop / (STOP_COUNT - 1), aspect)
      const startDepth = project(BEAM_START, pose, aspect).depth
      const endDepth = project(pointAt(totalLength), pose, aspect).depth
      const span = getVisibleSpan(startDepth, endDepth, 0.2)!
      expect(span).not.toBeNull()
      const fromDistance = span.from * totalLength
      const toDistance = span.to * totalLength
      const fromProjected = project(pointAt(fromDistance), pose, aspect)
      const toProjected = project(pointAt(toDistance), pose, aspect)
      const pathX = toProjected.x - fromProjected.x
      const pathY = toProjected.y - fromProjected.y
      const pathLengthSquared = pathX * pathX + pathY * pathY
      for (const distance of sampleDistances) {
        if (distance < fromDistance || distance > toDistance) continue
        const projected = project(pointAt(distance), pose, aspect)
        const progress = ((projected.x - fromProjected.x) * pathX + (projected.y - fromProjected.y) * pathY) / pathLengthSquared
        const recovered = getBeamWorldDistance(progress, fromDistance, toDistance, fromProjected.depth, toProjected.depth)
        expect(recovered, `parada ${stop}, distância ${distance}`).toBeCloseTo(distance, 4)
      }
    }
  })

  it('mantém a coordenada dos pulsos fixa em BEAM_LENGTH no centro da face mesmo com giro do cursor e rolagem', () => {
    const aspect = 16 / 10
    const normalLength = Math.hypot(PRISM_HEIGHT, PRISM_SIDE / 2)
    const baseNormal: Vector3 = [-PRISM_HEIGHT / normalLength, PRISM_SIDE / 2 / normalLength, 0]
    const rotateXY = ([x, y, z]: Vector3, rx: number, ry: number): Vector3 => {
      const yx = x * Math.cos(ry) + z * Math.sin(ry)
      const yz = -x * Math.sin(ry) + z * Math.cos(ry)
      return [yx, y * Math.cos(rx) - yz * Math.sin(rx), y * Math.sin(rx) + yz * Math.cos(rx)]
    }
    const rotatedNormal = rotateXY(baseNormal, 0.3, 0.5)
    for (const stop of [0, 0.6, 1.0, 1.6]) {
      const pose = getCameraPose(stop / (STOP_COUNT - 1), aspect)
      const contact = getEntryFaceContact({
        beamStart: BEAM_START,
        faceNormal: rotatedNormal,
        faceOffset: PRISM_HEIGHT / 3 + 0.1 / Math.SQRT2,
        cameraPosition: pose.position,
      })!
      const total = contact.distance + 0.9
      const pointOnRotatedBeam = (distance: number): Vector3 => [
        BEAM_START[0] + contact.direction[0] * distance,
        BEAM_START[1] + contact.direction[1] * distance,
        BEAM_START[2] + contact.direction[2] * distance,
      ]
      const span = getVisibleSpan(project(BEAM_START, pose, aspect).depth, project(pointOnRotatedBeam(total), pose, aspect).depth, 0.2)!
      const coordinateShift = BEAM_LENGTH - contact.distance
      const fromCoordinate = span.from * total + coordinateShift
      const toCoordinate = span.to * total + coordinateShift
      const fromProjected = project(pointOnRotatedBeam(span.from * total), pose, aspect)
      const toProjected = project(pointOnRotatedBeam(span.to * total), pose, aspect)
      const pathX = toProjected.x - fromProjected.x
      const pathY = toProjected.y - fromProjected.y
      const pathLengthSquared = pathX * pathX + pathY * pathY
      for (const offsetBeforeHit of [0, 1.5, 4]) {
        const sampleDistance = contact.distance - offsetBeforeHit
        if (sampleDistance < span.from * total) continue
        const projected = project(pointOnRotatedBeam(sampleDistance), pose, aspect)
        const progress = ((projected.x - fromProjected.x) * pathX + (projected.y - fromProjected.y) * pathY) / pathLengthSquared
        const recovered = getBeamWorldDistance(progress, fromCoordinate, toCoordinate, fromProjected.depth, toProjected.depth)
        expect(recovered, `parada ${stop}, recuo ${offsetBeforeHit}`).toBeCloseTo(BEAM_LENGTH - offsetBeforeHit, 4)
      }
    }
  })
})

describe('contato e visibilidade da face de entrada do prisma', () => {
  const normalLength = Math.hypot(PRISM_HEIGHT, PRISM_SIDE / 2)
  const faceNormal: Vector3 = [-PRISM_HEIGHT / normalLength, PRISM_SIDE / 2 / normalLength, 0]
  const faceAxisU: Vector3 = [0, 0, 1]
  const faceAxisV: Vector3 = [PRISM_SIDE / 2 / normalLength, PRISM_HEIGHT / normalLength, 0]
  const dot = (a: Vector3, b: Vector3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  const rotateY = ([x, y, z]: Vector3, angle: number): Vector3 => [
    x * Math.cos(angle) + z * Math.sin(angle),
    y,
    -x * Math.sin(angle) + z * Math.cos(angle),
  ]

  it('acerta BEAM_ENTRY no centro da face quando o prisma está sem giro e sem chanfro', () => {
    const contact = getEntryFaceContact({
      beamStart: BEAM_START,
      faceNormal,
      faceOffset: PRISM_HEIGHT / 3,
      cameraPosition: CAMERA_KEYFRAMES[1]!.position,
    })!
    expect(contact).not.toBeNull()
    expect(contact.point[0]).toBeCloseTo(BEAM_ENTRY[0], 5)
    expect(contact.point[1]).toBeCloseTo(BEAM_ENTRY[1], 5)
    expect(contact.point[2]).toBeCloseTo(BEAM_ENTRY[2], 5)
    expect(contact.distance).toBeCloseTo(BEAM_LENGTH, 5)
    expect(Math.hypot(...contact.direction)).toBeCloseTo(1, 5)
    expect(contact.facing).toBeGreaterThan(0.8)
  })

  it('acompanha sempre o centro exato da face girada pelo cursor e atualiza a visibilidade real dela na câmera', () => {
    const angle = 0.5
    const rotatedNormal = rotateY(faceNormal, angle)
    const rotatedAxisU = rotateY(faceAxisU, angle)
    const rotatedAxisV = rotateY(faceAxisV, angle)
    const cameraAtOblique = getCameraPose(1.75 / (STOP_COUNT - 1), 16 / 10).position
    const unrotated = getEntryFaceContact({
      beamStart: BEAM_START,
      faceNormal,
      faceOffset: PRISM_HEIGHT / 3 + 0.1 / Math.SQRT2,
      cameraPosition: cameraAtOblique,
    })!
    const rotated = getEntryFaceContact({
      beamStart: BEAM_START,
      faceNormal: rotatedNormal,
      faceOffset: PRISM_HEIGHT / 3 + 0.1 / Math.SQRT2,
      cameraPosition: cameraAtOblique,
    })!
    // Sem giro a face já virou de costas; girada para a câmera ela está aberta e o feixe mira o centro exato (u=0, v=0).
    expect(unrotated.facing).toBeLessThan(0.05)
    expect(rotated.facing).toBeGreaterThan(0.35)
    expect(dot(rotated.point, rotatedAxisU)).toBeCloseTo(0, 6)
    expect(dot(rotated.point, rotatedAxisV)).toBeCloseTo(0, 6)
    expect(dot(rotated.point, rotatedNormal)).toBeCloseTo(PRISM_HEIGHT / 3 + 0.1 / Math.SQRT2, 6)
    // A direção do feixe aponta exatamente de BEAM_START para o centro girado da face.
    expect(BEAM_START[0] + rotated.direction[0] * rotated.distance).toBeCloseTo(rotated.point[0], 5)
    expect(BEAM_START[1] + rotated.direction[1] * rotated.distance).toBeCloseTo(rotated.point[1], 5)
    expect(BEAM_START[2] + rotated.direction[2] * rotated.distance).toBeCloseTo(rotated.point[2], 5)
  })

  it('devolve null quando a origem do feixe está atrás ou sobre o plano da face', () => {
    expect(getEntryFaceContact({
      beamStart: [0, 0, 0],
      faceNormal,
      faceOffset: PRISM_HEIGHT / 3,
      cameraPosition: CAMERA_KEYFRAMES[1]!.position,
    })).toBeNull()
    expect(getEntryFaceContact({
      beamStart: [BEAM_ENTRY[0], BEAM_ENTRY[1], BEAM_ENTRY[2]],
      faceNormal,
      faceOffset: PRISM_HEIGHT / 3,
      cameraPosition: CAMERA_KEYFRAMES[1]!.position,
    })).toBeNull()
    expect(getEntryFaceContact({
      beamStart: [BEAM_ENTRY[0], BEAM_ENTRY[1], 1],
      faceNormal,
      faceOffset: PRISM_HEIGHT / 3,
      cameraPosition: CAMERA_KEYFRAMES[1]!.position,
    })).toBeNull()
  })

  it('mantém o impacto desligado na abertura e na parada do prisma, quando a face está de costas', () => {
    for (const stop of [0, 2]) {
      const contact = getEntryFaceContact({
        beamStart: BEAM_START,
        faceNormal,
        faceOffset: PRISM_HEIGHT / 3 + 0.1 / Math.SQRT2,
        cameraPosition: CAMERA_KEYFRAMES[stop]!.position,
      })!
      expect(getEntryFaceVisibility(contact.facing)).toEqual({ beamOverFace: 0, impactAmount: 0 })
    }
  })

  it('acende o impacto de forma suave assim que a face de entrada abre o bastante para aparecer, mantendo desligado de costas e na quina rasa', () => {
    expect(getEntryFaceVisibility(-0.29)).toEqual({ beamOverFace: 0, impactAmount: 0 })
    expect(getEntryFaceVisibility(0)).toEqual({ beamOverFace: 0, impactAmount: 0 })
    // Quina quase de perfil: o feixe começa a cruzar a aresta, ainda sem impacto até 0,04.
    const edge = getEntryFaceVisibility(0.03)
    expect(edge.beamOverFace).toBeGreaterThan(0)
    expect(edge.impactAmount).toBe(0)
    expect(getEntryFaceVisibility(0.04).impactAmount).toBe(0)
    // Face já visível em ângulo raso (mouse para o lado na abertura ou início/fim da transição na rolagem): um pouco de impacto já aparece.
    const oblique = getEntryFaceVisibility(0.11)
    expect(oblique.beamOverFace).toBe(1)
    expect(oblique.impactAmount).toBeGreaterThan(0.15)
    expect(oblique.impactAmount).toBeLessThan(0.6)
    // Face abrindo mais: impacto cresce suave e chega a 1 em 0,24.
    const opening = getEntryFaceVisibility(0.18)
    expect(opening.beamOverFace).toBe(1)
    expect(opening.impactAmount).toBeGreaterThan(oblique.impactAmount)
    expect(opening.impactAmount).toBeLessThan(1)
    expect(getEntryFaceVisibility(0.24)).toEqual({ beamOverFace: 1, impactAmount: 1 })
    expect(getEntryFaceVisibility(0.89)).toEqual({ beamOverFace: 1, impactAmount: 1 })
  })
})

describe('contato e visibilidade da face de saída do prisma', () => {
  const normalLength = Math.hypot(PRISM_HEIGHT, PRISM_SIDE / 2)
  const faceNormal: Vector3 = [PRISM_HEIGHT / normalLength, PRISM_SIDE / 2 / normalLength, 0]
  const faceAxisU: Vector3 = [0, 0, 1]
  const faceAxisV: Vector3 = [-PRISM_SIDE / 2 / normalLength, PRISM_HEIGHT / normalLength, 0]
  const dot = (a: Vector3, b: Vector3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  const rotateY = ([x, y, z]: Vector3, angle: number): Vector3 => [
    x * Math.cos(angle) + z * Math.sin(angle),
    y,
    -x * Math.sin(angle) + z * Math.cos(angle),
  ]

  it('acerta RAY_EXIT exato sem giro e sem chanfro', () => {
    expect(RAY_EXIT_RATIO).toBeCloseTo(0.42, 6)
    expect(EXIT_FACE_V_OFFSET).toBeCloseTo((0.42 - 0.5) * PRISM_SIDE, 6)
    const contact = getExitFaceContact({
      faceNormal,
      faceAxisV,
      faceOffset: PRISM_HEIGHT / 3,
      faceVOffset: EXIT_FACE_V_OFFSET,
      cameraPosition: CAMERA_KEYFRAMES[0]!.position,
    })
    expect(contact.point[0]).toBeCloseTo(RAY_EXIT[0], 5)
    expect(contact.point[1]).toBeCloseTo(RAY_EXIT[1], 5)
    expect(contact.point[2]).toBeCloseTo(RAY_EXIT[2], 5)
    expect(contact.facing).toBeGreaterThan(0.25)
  })

  it('acompanha o ponto exato da face direita chanfrada e girada pelo cursor e atualiza a visibilidade', () => {
    const faceOffset = PRISM_HEIGHT / 3 + 0.1
    const angle = -0.5
    const rotatedNormal = rotateY(faceNormal, angle)
    const rotatedAxisU = rotateY(faceAxisU, angle)
    const rotatedAxisV = rotateY(faceAxisV, angle)
    const cameraAtStop2 = CAMERA_KEYFRAMES[2]!.position
    const unrotated = getExitFaceContact({
      faceNormal,
      faceAxisV,
      faceOffset,
      faceVOffset: EXIT_FACE_V_OFFSET,
      cameraPosition: cameraAtStop2,
    })
    const rotated = getExitFaceContact({
      faceNormal: rotatedNormal,
      faceAxisV: rotatedAxisV,
      faceOffset,
      faceVOffset: EXIT_FACE_V_OFFSET,
      cameraPosition: cameraAtStop2,
    })
    expect(unrotated.facing).toBeLessThan(0)
    expect(rotated.facing).toBeGreaterThan(0.25)
    expect(dot(rotated.point, rotatedAxisU)).toBeCloseTo(0, 6)
    expect(dot(rotated.point, rotatedAxisV)).toBeCloseTo(EXIT_FACE_V_OFFSET, 6)
    expect(dot(rotated.point, rotatedNormal)).toBeCloseTo(faceOffset, 6)
  })

  it('devolve facing 0 quando a câmera coincide com o ponto de saída', () => {
    const contact = getExitFaceContact({
      faceNormal,
      faceAxisV,
      faceOffset: PRISM_HEIGHT / 3,
      faceVOffset: EXIT_FACE_V_OFFSET,
      cameraPosition: RAY_EXIT,
    })
    expect(contact.facing).toBe(0)
  })

  it('mantém o impacto de saída aceso na abertura e na autoria, e desligado na luz e no prisma em repouso', () => {
    const faceOffset = PRISM_HEIGHT / 3 + 0.1
    for (const stop of [0, 5]) {
      const contact = getExitFaceContact({
        faceNormal,
        faceAxisV,
        faceOffset,
        faceVOffset: EXIT_FACE_V_OFFSET,
        cameraPosition: CAMERA_KEYFRAMES[stop]!.position,
      })
      expect(getExitFaceVisibility(contact.facing).impactAmount, `parada ${stop}`).toBeGreaterThan(0.8)
    }
    for (const stop of [1, 2]) {
      const contact = getExitFaceContact({
        faceNormal,
        faceAxisV,
        faceOffset,
        faceVOffset: EXIT_FACE_V_OFFSET,
        cameraPosition: CAMERA_KEYFRAMES[stop]!.position,
      })
      expect(getExitFaceVisibility(contact.facing), `parada ${stop}`).toEqual({ impactAmount: 0 })
    }
  })

  it('segue a mesma curva suave de visibilidade da face de entrada', () => {
    expect(getExitFaceVisibility(-0.5)).toEqual({ impactAmount: 0 })
    expect(getExitFaceVisibility(0)).toEqual({ impactAmount: 0 })
    expect(getExitFaceVisibility(0.03)).toEqual({ impactAmount: 0 })
    const oblique = getExitFaceVisibility(0.11)
    expect(oblique.impactAmount).toBeGreaterThan(0.15)
    expect(oblique.impactAmount).toBeLessThan(0.6)
    const opening = getExitFaceVisibility(0.18)
    expect(opening.impactAmount).toBeGreaterThan(oblique.impactAmount)
    expect(opening.impactAmount).toBeLessThan(1)
    expect(getExitFaceVisibility(0.24)).toEqual({ impactAmount: 1 })
    expect(getExitFaceVisibility(0.89)).toEqual({ impactAmount: 1 })
  })
})

describe('foco da cena em cada parada', () => {
  it('só as paradas do meio que falam de algo da cena têm âncora', () => {
    expect(STOP_ANCHORS).toHaveLength(STOP_COUNT)
    expect(STOP_ANCHORS.map(anchor => anchor !== null)).toEqual([false, true, true, true, true, false, false])
    for (const stop of [0, 5, 6]) expect(getStopAnchor(stopProgress(stop))).toBeNull()
  })

  it('o foco aparece inteiro na parada e some antes do meio do caminho', () => {
    expect(getStopAnchor(stopProgress(2))).toMatchObject({ stop: 2, strength: 1 })
    expect(getStopAnchor(stopProgress(2.5))).toBeNull()
    expect(getStopAnchor(stopProgress(2.45))).toBeNull()
    const nearby = getStopAnchor(stopProgress(2.2))!
    expect(nearby.stop).toBe(2)
    expect(nearby.strength).toBeGreaterThan(0)
    expect(nearby.strength).toBeLessThan(1)
  })

  it('cada âncora cai dentro da tela, à frente da câmera e do lado da cena (não atrás do texto)', () => {
    for (const aspect of [ASPECTS.landscape, ASPECTS.wide]) {
      for (const stop of [1, 2, 3, 4]) {
        const anchor = getStopAnchor(stopProgress(stop))!
        const screen = project(anchor.point, getCameraPose(stopProgress(stop), aspect), aspect)
        expect(screen.depth, `parada ${stop}`).toBeGreaterThan(0)
        expect(Math.abs(screen.y), `parada ${stop}`).toBeLessThan(0.85)
        expect(screen.x, `parada ${stop}`).toBeGreaterThan(0)
        expect(screen.x, `parada ${stop}`).toBeLessThan(0.9)
      }
    }
  })
})

describe('o mercado no leque', () => {
  it('a maior variação do momento acende o raio por inteiro, e as menores ficam proporcionais', () => {
    const { strengths, isUp, hasData } = getRayMarket([8, -2, 0, null])
    expect(strengths[0]).toBeCloseTo(1)
    expect(strengths[1]).toBeCloseTo(Math.sqrt(2 / 8))
    expect(strengths[2]).toBe(0)
    expect(strengths[3]).toBe(0)
    expect(isUp).toEqual([true, false, true, false])
    expect(hasData).toEqual([true, true, true, false])
  })

  it('num dia parado nenhum raio acende demais', () => {
    expect(getRayMarket([0.5, -0.2]).strengths[0]).toBeCloseTo(Math.sqrt(0.5 / 3))
  })

  it('etiqueta as maiores altas e as maiores quedas, na ordem dos raios', () => {
    expect(getRayMarket([1, 9, -4, 3, -1, 6, null, -7, 0.5], 2).labeled).toEqual([1, 2, 5, 7])
  })
})

describe('candles correndo pelos raios', () => {
  it('põe a vela mais nova primeiro, com corpo relativo ao maior da moeda e a direção dela', () => {
    const texels = composeCandleTexels([[{ open: 100, close: 104 }, { open: 104, close: 102 }], null])
    expect(texels).toHaveLength(2 * CANDLE_SLOTS * 4)
    // Coluna 0: a vela mais nova (queda de 2 em 104), corpo metade do maior.
    expect(Array.from(texels.slice(0, 4))).toEqual([Math.round((2 / 104) / (4 / 100) * 255), 0, 0, 255])
    expect(Array.from(texels.slice(4, 8))).toEqual([255, 255, 0, 255])
    // Sem mais velas, e o raio sem dado, ficam zerados.
    expect(texels[8 + 3]).toBe(0)
    expect(Math.max(...texels.slice(CANDLE_SLOTS * 4))).toBe(0)
  })

  it('a vela quase parada ainda aparece', () => {
    const texels = composeCandleTexels([[{ open: 100, close: 110 }, { open: 110, close: 110 }]])
    expect(texels[0]).toBe(Math.round(0.22 * 255))
  })
})

describe('posicionamento sem colisão das etiquetas ao longo dos raios', () => {
  function getCorners(placement: RayLabelPlacement) {
    const cosAngle = Math.cos(placement.angle)
    const sinAngle = Math.sin(placement.angle)
    return [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([signX, signY]) => ({
      x: placement.centerX + cosAngle * signX! * placement.halfLength - sinAngle * signY! * placement.halfHeight,
      y: placement.centerY + sinAngle * signX! * placement.halfLength + cosAngle * signY! * placement.halfHeight,
    }))
  }

  function hasCollision(first: RayLabelPlacement, second: RayLabelPlacement) {
    const axes = [first.angle, first.angle + Math.PI / 2, second.angle, second.angle + Math.PI / 2]
      .map(angle => ({ x: Math.cos(angle), y: Math.sin(angle) }))
    const firstCorners = getCorners(first)
    const secondCorners = getCorners(second)
    for (const axis of axes) {
      const firstProjections = firstCorners.map(point => point.x * axis.x + point.y * axis.y)
      const secondProjections = secondCorners.map(point => point.x * axis.x + point.y * axis.y)
      if (Math.max(...firstProjections) < Math.min(...secondProjections) || Math.max(...secondProjections) < Math.min(...firstProjections)) {
        return false
      }
    }
    return true
  }

  it('distribui as etiquetas em faixas escalonadas no raio, mantendo ângulo legível e distância 3D exata', () => {
    const candidates: RayLabelCandidate[] = [
      { index: 4, x1: 200, y1: 180, distance1: 4, depth1: 5, x2: 1400, y2: 360, distance2: 45, depth2: 36, width: 130 },
      // Segmento invertido (x2 < x1): o ângulo devolvido ainda precisa ficar entre -pi/2 e pi/2.
      { index: 18, x1: 1400, y1: 620, distance1: 45, depth1: 36, x2: 200, y2: 410, distance2: 4, depth2: 5, width: 140 },
      { index: 31, x1: 200, y1: 640, distance1: 4, depth1: 5, x2: 1400, y2: 860, distance2: 45, depth2: 36, width: 120 },
    ]
    const placements = composeRayLabelLayout(candidates, { viewportWidth: 1440, viewportHeight: 900, capsuleHeight: 22 })
    expect(placements).toHaveLength(3)
    expect(MAX_RAY_LABELS).toBe(40)
    // Três colunas distintas nas três primeiras etiquetas.
    expect(Math.abs(placements[0]!.centerX - placements[1]!.centerX)).toBeGreaterThan(100)
    expect(Math.abs(placements[1]!.centerX - placements[2]!.centerX)).toBeGreaterThan(100)
    // A etiqueta 18 cai exatamente sobre a reta do raio e recupera a distância 3D pela projeção perspectiva.
    const second = placements[1]!
    const expectedProgress = (second.centerX - 1400) / (200 - 1400)
    expect(second.centerY).toBeCloseTo(620 + expectedProgress * (410 - 620), 4)
    expect(second.angle).toBeGreaterThan(-Math.PI / 2)
    expect(second.angle).toBeLessThan(Math.PI / 2)
    expect(second.worldDistance).toBeCloseTo(getBeamWorldDistance(expectedProgress, 45, 4, 36, 5), 4)
  })

  it('evita colisão quando quatro raios vizinhos disputam espaço na mesma faixa vertical', () => {
    const candidates: RayLabelCandidate[] = [0, 1, 2, 3].map(offset => ({
      index: 10 + offset,
      x1: 200,
      y1: 360 + offset * 14,
      distance1: 4,
      depth1: 5,
      x2: 1400,
      y2: 500 + offset * 16,
      distance2: 45,
      depth2: 36,
      width: 144,
    }))
    const placements = composeRayLabelLayout(candidates, { viewportWidth: 1440, viewportHeight: 900, capsuleHeight: 24, paddingPx: 8 })
    expect(placements.length).toBeGreaterThanOrEqual(3)
    for (let first = 0; first < placements.length; first++) {
      for (let second = first + 1; second < placements.length; second++) {
        expect(hasCollision(placements[first]!, placements[second]!), `colisão entre ${first} e ${second}`).toBe(false)
      }
    }
  })

  it('mantém os quatro cantos da cápsula rotacionada dentro da área segura à direita do texto', () => {
    const candidates: RayLabelCandidate[] = [
      { index: 2, x1: 100, y1: 60, distance1: 4, depth1: 5, x2: 1300, y2: 140, distance2: 45, depth2: 36, width: 160 },
      { index: 20, x1: 100, y1: 420, distance1: 4, depth1: 5, x2: 1300, y2: 540, distance2: 45, depth2: 36, width: 160 },
    ]
    const placements = composeRayLabelLayout(candidates, {
      viewportWidth: 1280,
      viewportHeight: 800,
      capsuleHeight: 24,
      minLeftFraction: 0.47,
      rightMarginPx: 54,
      edgeMarginPx: 56,
    })
    expect(placements.length).toBeGreaterThan(0)
    for (const placement of placements) {
      for (const corner of getCorners(placement)) {
        expect(corner.x).toBeGreaterThanOrEqual(1280 * 0.47 - 1e-4)
        expect(corner.x).toBeLessThanOrEqual(1280 - 54 + 1e-4)
        expect(corner.y).toBeGreaterThanOrEqual(56 - 1e-4)
        expect(corner.y).toBeLessThanOrEqual(800 - 56 + 1e-4)
      }
    }
  })

  it('omite etiquetas que não cabem sem sobreposição ou ficam fora da tela', () => {
    const candidates: RayLabelCandidate[] = [
      // Raio fora da altura segura.
      { index: 0, x1: 200, y1: 12, distance1: 4, depth1: 5, x2: 1400, y2: 20, distance2: 45, depth2: 36, width: 130 },
      // Dois raios exatamente idênticos numa janela muito estreita onde só cabe uma etiqueta.
      { index: 1, x1: 300, y1: 400, distance1: 4, depth1: 5, x2: 760, y2: 420, distance2: 45, depth2: 36, width: 220 },
      { index: 2, x1: 300, y1: 400, distance1: 4, depth1: 5, x2: 760, y2: 420, distance2: 45, depth2: 36, width: 220 },
    ]
    const placements = composeRayLabelLayout(candidates, { viewportWidth: 760, viewportHeight: 720, capsuleHeight: 24 })
    expect(placements.map(item => item.index)).toEqual([1])
  })

  it('respeita o teto MAX_RAY_LABELS e devolve vazio para tela ou largura inválidas', () => {
    const manyCandidates: RayLabelCandidate[] = Array.from({ length: 45 }, (_, index) => ({
      index,
      x1: 200,
      y1: 50 + index * 24,
      distance1: 4,
      depth1: 5,
      x2: 1400,
      y2: 70 + index * 24,
      distance2: 45,
      depth2: 36,
      width: 52,
      height: 12,
      tier: 'secondary',
    }))
    expect(composeRayLabelLayout(manyCandidates, { viewportWidth: 1440, viewportHeight: 1200, capsuleHeight: 16 })).toHaveLength(MAX_RAY_LABELS)
    expect(composeRayLabelLayout(manyCandidates, { viewportWidth: 0, viewportHeight: 900, capsuleHeight: 16 })).toEqual([])
    expect(composeRayLabelLayout([{ ...manyCandidates[0]!, width: Number.NaN }], { viewportWidth: 1440, viewportHeight: 900, capsuleHeight: 16 })).toEqual([])
  })

  it('prioriza os 6 destaques sobre as 34 secundárias e encaixa as 40 moedas na câmera real do espectro sem colisões', () => {
    const aspect = 1440 / 900
    const pose = getCameraPose(stopProgress(3), aspect)
    const rays = getRayLayout(40, 0.5, RAY_BASE_ANGLE)
    const featuredIndices = new Set([5, 12, 24, 31, 33, 37])
    const candidates: RayLabelCandidate[] = []

    rays.forEach((ray, index) => {
      const pointAt = (distance: number): Vector3 => [
        RAY_EXIT[0] + ray.direction[0] * distance,
        RAY_EXIT[1] + ray.direction[1] * distance,
        RAY_EXIT[2] + ray.direction[2] * distance,
      ]
      const near = project(pointAt(3), pose, aspect)
      const far = project(pointAt(45), pose, aspect)
      const isFeatured = featuredIndices.has(index)
      candidates.push({
        index,
        x1: (near.x * 0.5 + 0.5) * 1440,
        y1: (0.5 - near.y * 0.5) * 900,
        distance1: 3,
        depth1: near.depth,
        x2: (far.x * 0.5 + 0.5) * 1440,
        y2: (0.5 - far.y * 0.5) * 900,
        distance2: 45,
        depth2: far.depth,
        width: isFeatured ? 124 : 46,
        height: isFeatured ? 15 : 12,
        tier: isFeatured ? 'featured' : 'secondary',
      })
    })

    const placements = composeRayLabelLayout(candidates, { viewportWidth: 1440, viewportHeight: 900, capsuleHeight: 15 })
    const placedFeatured = placements.filter(item => item.tier === 'featured')
    // Todos os 6 destaques entram com prioridade e as 40 moedas cabem no leque em 1440×900 sem sobreposição.
    expect(placedFeatured).toHaveLength(6)
    expect(placements.length).toBeGreaterThanOrEqual(38)
    for (let first = 0; first < placements.length; first++) {
      for (let second = first + 1; second < placements.length; second++) {
        expect(hasCollision(placements[first]!, placements[second]!), `colisão entre ${placements[first]!.index} e ${placements[second]!.index}`).toBe(false)
      }
    }
  })

  it('aloca destaque antes de secundária mesmo quando ambos disputam o mesmo raio', () => {
    const candidates: RayLabelCandidate[] = [
      { index: 1, x1: 300, y1: 420, distance1: 4, depth1: 5, x2: 760, y2: 440, distance2: 45, depth2: 36, width: 200, height: 12, tier: 'secondary' },
      { index: 2, x1: 300, y1: 420, distance1: 4, depth1: 5, x2: 760, y2: 440, distance2: 45, depth2: 36, width: 200, height: 15, tier: 'featured' },
    ]
    const placements = composeRayLabelLayout(candidates, { viewportWidth: 760, viewportHeight: 720, capsuleHeight: 15 })
    expect(placements.map(item => item.index)).toEqual([2])
    expect(placements[0]!.tier).toBe('featured')
  })
})
