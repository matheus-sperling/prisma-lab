// Malha do prisma: triângulo extrudado com chanfro redondo, em fileiras alinhadas. Uma fileira de
// vértices cai exatamente onde a face plana vira quina, e a normal vem da forma, não da média dos
// triângulos: com a malha irregular, o reflexo terminava em dentes de serra perto da base.
import { PRISM_BEVEL, PRISM_DEPTH, PRISM_HEIGHT, PRISM_SIDE } from './model'

/** Divisões de cada lado, da profundidade, do arco do chanfro e de cada ponta em esquadria. */
const SIDE_SEGMENTS = 40
const DEPTH_SEGMENTS = 30
const BEVEL_SEGMENTS = 6
const CORNER_SEGMENTS = 5

type Point = readonly [number, number]

/** Triângulo de dentro, sem o chanfro, no sentido anti-horário visto de frente. */
const CORNERS: readonly Point[] = [[0, PRISM_HEIGHT * 2 / 3], [-PRISM_SIDE / 2, -PRISM_HEIGHT / 3], [PRISM_SIDE / 2, -PRISM_HEIGHT / 3]]
const CORE_DEPTH = PRISM_DEPTH / 2 - PRISM_BEVEL

export interface PrismMesh { positions: Float32Array; normals: Float32Array; indices: Uint32Array }

export function composePrismMesh(): PrismMesh {
  const positions: number[] = []
  const normals: number[] = []
  const indices: number[] = []
  const vertexIndices = new Map<string, number>()

  /** Vértice neste ponto, um só por posição. A normal aponta do miolo do prisma (sem chanfro) para ele. */
  const addVertex = (x: number, y: number, z: number, normal: readonly [number, number, number]) => {
    const key = [x, y, z].map(value => Math.round(value * 1e5)).join()
    const known = vertexIndices.get(key)
    if (known !== undefined) return known
    const length = Math.hypot(...normal)
    const index = positions.length / 3
    positions.push(x, y, z)
    normals.push(normal[0] / length, normal[1] / length, normal[2] / length)
    vertexIndices.set(key, index)
    return index
  }
  /** Triângulo, menos os que se fecham num ponto só (as pontas, onde o chanfro começa). */
  const addTriangle = (first: number, second: number, third: number) => {
    if (first !== second && second !== third && third !== first) indices.push(first, second, third)
  }

  // Perfil da frente para trás: quanto o contorno se abre e a que profundidade.
  const profile: { spread: number; z: number }[] = []
  for (let step = 0; step <= BEVEL_SEGMENTS; step++) {
    const angle = step / BEVEL_SEGMENTS * Math.PI / 2
    profile.push({ spread: Math.sin(angle) * PRISM_BEVEL, z: CORE_DEPTH + Math.cos(angle) * PRISM_BEVEL })
  }
  for (let step = 1; step < DEPTH_SEGMENTS; step++) profile.push({ spread: PRISM_BEVEL, z: CORE_DEPTH * (1 - 2 * step / DEPTH_SEGMENTS) })
  profile.push(...profile.slice(0, BEVEL_SEGMENTS + 1).reverse().map(({ spread, z }) => ({ spread, z: -z })))

  for (let side = 0; side < 3; side++) {
    const from = CORNERS[side]!
    const to = CORNERS[(side + 1) % 3]!
    const along: Point = [(to[0] - from[0]) / PRISM_SIDE, (to[1] - from[1]) / PRISM_SIDE]
    const outward: Point = [along[1], -along[0]]
    const rows = profile.map(({ spread, z }) => {
      const row: number[] = []
      for (let step = -CORNER_SEGMENTS; step <= SIDE_SEGMENTS + CORNER_SEGMENTS; step++) {
        const flatDistance = Math.min(SIDE_SEGMENTS, Math.max(0, step)) / SIDE_SEGMENTS * PRISM_SIDE
        // Depois do miolo, o lado segue até a ponta em esquadria.
        const cornerStep = step < 0 ? step : Math.max(0, step - SIDE_SEGMENTS)
        const overhang = cornerStep / CORNER_SEGMENTS * spread * Math.sqrt(3)
        const distance = flatDistance + overhang
        row.push(addVertex(
          from[0] + along[0] * distance + outward[0] * spread,
          from[1] + along[1] * distance + outward[1] * spread,
          z,
          [along[0] * overhang + outward[0] * spread, along[1] * overhang + outward[1] * spread, z - Math.min(CORE_DEPTH, Math.max(-CORE_DEPTH, z))],
        ))
      }
      return row
    })
    for (let row = 0; row + 1 < rows.length; row++) {
      for (let column = 0; column + 1 < rows[row]!.length; column++) {
        const [front, nextFront, back, nextBack] = [rows[row]![column]!, rows[row]![column + 1]!, rows[row + 1]![column]!, rows[row + 1]![column + 1]!]
        addTriangle(front, back, nextBack)
        addTriangle(front, nextBack, nextFront)
      }
    }
  }

  // Tampas da frente e de trás: a borda usa os mesmos vértices do começo do chanfro.
  for (const facing of [1, -1] as const) {
    const [top, left, right] = CORNERS as [Point, Point, Point]
    const getCapVertex = (row: number, column: number) => {
      const leftShare = (row - column) / SIDE_SEGMENTS
      const rightShare = column / SIDE_SEGMENTS
      const topShare = 1 - leftShare - rightShare
      return addVertex(
        top[0] * topShare + left[0] * leftShare + right[0] * rightShare,
        top[1] * topShare + left[1] * leftShare + right[1] * rightShare,
        facing * PRISM_DEPTH / 2,
        [0, 0, facing],
      )
    }
    const addCapTriangle = (first: number, second: number, third: number) => facing > 0 ? addTriangle(first, second, third) : addTriangle(first, third, second)
    for (let row = 0; row < SIDE_SEGMENTS; row++) {
      for (let column = 0; column <= row; column++) {
        addCapTriangle(getCapVertex(row, column), getCapVertex(row + 1, column), getCapVertex(row + 1, column + 1))
        if (column < row) addCapTriangle(getCapVertex(row, column), getCapVertex(row + 1, column + 1), getCapVertex(row, column + 1))
      }
    }
  }
  return { positions: new Float32Array(positions), normals: new Float32Array(normals), indices: new Uint32Array(indices) }
}
