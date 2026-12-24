import { describe, expect, it } from 'vitest'
import { composePrismMesh } from '../app/utils/prism-scene/prism-mesh'
import { PRISM_BEVEL, PRISM_DEPTH, PRISM_HEIGHT, PRISM_SIDE } from '../app/utils/prism-scene/model'

const { positions, normals, indices } = composePrismMesh()
const getVector = (values: ArrayLike<number>, index: number) => [values[index * 3]!, values[index * 3 + 1]!, values[index * 3 + 2]!] as const
const dot = (first: readonly number[], second: readonly number[]) => first[0]! * second[0]! + first[1]! * second[1]! + first[2]! * second[2]!

describe('malha do prisma', () => {
  it('tem o tamanho do prisma e cabe no limite de vértices', () => {
    const bounds = [0, 1, 2].map((axis) => {
      const values = Array.from({ length: positions.length / 3 }, (_, index) => positions[index * 3 + axis]!)
      return [Math.min(...values), Math.max(...values)]
    })
    // Cantos em esquadria: a ponta avança o dobro do chanfro, e os da base, raiz de 3 vezes.
    expect(bounds[0]![1]).toBeCloseTo(PRISM_SIDE / 2 + PRISM_BEVEL * Math.sqrt(3), 5)
    expect(bounds[0]![0]).toBeCloseTo(-bounds[0]![1]!, 5)
    expect(bounds[1]![0]).toBeCloseTo(-PRISM_HEIGHT / 3 - PRISM_BEVEL, 5)
    expect(bounds[1]![1]).toBeCloseTo(PRISM_HEIGHT * 2 / 3 + PRISM_BEVEL * 2, 5)
    expect(bounds[2]).toEqual([expect.closeTo(-PRISM_DEPTH / 2, 5), expect.closeTo(PRISM_DEPTH / 2, 5)])
    expect(positions.length / 3).toBeLessThan(17_546)
  })

  it('é fechada: cada aresta liga exatamente dois triângulos, um em cada sentido', () => {
    const edges = new Set<string>()
    for (let index = 0; index < indices.length; index += 3) {
      for (let corner = 0; corner < 3; corner++) {
        const edge = `${indices[index + corner]}>${indices[index + (corner + 1) % 3]}`
        expect(edges.has(edge)).toBe(false)
        edges.add(edge)
      }
    }
    for (const edge of edges) expect(edges.has(edge.split('>').reverse().join('>'))).toBe(true)
  })

  it('tem triângulos virados para fora, de acordo com as normais', () => {
    for (let index = 0; index < indices.length; index += 3) {
      const [first, second, third] = [0, 1, 2].map(corner => getVector(positions, indices[index + corner]!))
      const [u, v] = [second!, third!].map(point => point.map((value, axis) => value - first![axis]!))
      const face = [u![1]! * v![2]! - u![2]! * v![1]!, u![2]! * v![0]! - u![0]! * v![2]!, u![0]! * v![1]! - u![1]! * v![0]!]
      expect(Math.hypot(...face)).toBeGreaterThan(1e-8)
      for (let corner = 0; corner < 3; corner++) expect(dot(face, getVector(normals, indices[index + corner]!))).toBeGreaterThan(0)
    }
  })

  it('reflete reto até o fim da face plana: sem normais tortas, o reflexo não termina em dentes de serra', () => {
    let flatCount = 0
    for (let index = 0; index < positions.length / 3; index++) {
      const [x, y, z] = getVector(positions, index)
      const normal = getVector(normals, index)
      expect(Math.hypot(...normal)).toBeCloseTo(1, 5)
      if (Math.abs(y + PRISM_HEIGHT / 3 + PRISM_BEVEL) > 1e-5 || Math.abs(x) > PRISM_SIDE / 2 + 1e-5 || Math.abs(z) > PRISM_DEPTH / 2 - PRISM_BEVEL + 1e-5) continue
      flatCount++
      expect(normal[1]).toBeCloseTo(-1, 5)
    }
    expect(flatCount).toBeGreaterThan(500)
  })
})
