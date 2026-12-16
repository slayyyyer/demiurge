import { CELL, CHUNK, CHUNKS, coord, index, SIZE, type Field } from '../shared/field.ts'
import type { Vec3 } from '../shared/passage.ts'

export type Surface = {
  positions: Float32Array; normals: Float32Array; materials: Uint8Array; openness: Float32Array; indices: Uint32Array
}

const SIDE = CHUNK + 1
const corner = new Float64Array(8)
const ids = new Int32Array(SIDE * SIDE * SIDE)

/**
 * Surface nets: one vertex in every cube the surface passes through, joined
 * across every grid edge it crosses. A chunk also builds the cubes just before
 * its border, and only joins edges that start inside it, so neighbours meet
 * exactly with nothing missing and nothing doubled.
 */
export function buildSurface(field: Field, chunk: number): Surface {
  const start: Vec3 = [
    (chunk % CHUNKS[0]) * CHUNK, Math.floor(chunk / (CHUNKS[0] * CHUNKS[2])) * CHUNK, (Math.floor(chunk / CHUNKS[0]) % CHUNKS[2]) * CHUNK,
  ]
  const positions: number[] = [], normals: number[] = [], materials: number[] = [], openness: number[] = [], indices: number[] = []
  const id = (i: number, j: number, k: number) => i + 1 + SIDE * (k + 1 + SIDE * (j + 1))

  for (let j = -1; j < CHUNK; j++) for (let k = -1; k < CHUNK; k++) for (let i = -1; i < CHUNK; i++) {
    const gi = start[0] + i, gj = start[1] + j, gk = start[2] + k
    let inside = 0
    for (let c = 0; c < 8; c++) {
      corner[c] = field.sample(gi + (c & 1), gj + ((c >> 1) & 1), gk + (c >> 2))
      if (corner[c] < 0) inside++
    }
    if (inside === 0 || inside === 8) { ids[id(i, j, k)] = -1; continue }

    // The vertex is the average of the points where the surface crosses the cube's edges.
    let x = 0, y = 0, z = 0, crossings = 0
    for (let a = 0; a < 8; a++) for (let bit = 1; bit < 8; bit <<= 1) {
      const b = a | bit
      if (a === b || corner[a] < 0 === corner[b] < 0) continue
      const t = corner[a] / (corner[a] - corner[b])
      x += (a & 1) + (bit === 1 ? t : 0); y += ((a >> 1) & 1) + (bit === 2 ? t : 0); z += (a >> 2) + (bit === 4 ? t : 0)
      crossings++
    }
    const p: Vec3 = [coord(0, gi) + (x / crossings) * CELL, coord(1, gj) + (y / crossings) * CELL, coord(2, gk) + (z / crossings) * CELL]

    let nx = field.distanceAt([p[0] + CELL, p[1], p[2]]) - field.distanceAt([p[0] - CELL, p[1], p[2]])
    let ny = field.distanceAt([p[0], p[1] + CELL, p[2]]) - field.distanceAt([p[0], p[1] - CELL, p[2]])
    let nz = field.distanceAt([p[0], p[1], p[2] + CELL]) - field.distanceAt([p[0], p[1], p[2] - CELL])
    const length = Math.hypot(nx, ny, nz) || 1
    nx /= length; ny /= length; nz /= length

    let blocked = 0
    for (const [step, weight] of [[1, 0.5], [2, 0.3], [4, 0.2]])
      blocked += weight * Math.min(1, Math.max(0, 1 - field.distanceAt([p[0] + nx * step, p[1] + ny * step, p[2] + nz * step]) / step))

    let deepest = 0
    for (let c = 1; c < 8; c++) if (corner[c] < corner[deepest]) deepest = c
    const m = [gi + (deepest & 1), gj + ((deepest >> 1) & 1), gk + (deepest >> 2)].map((v, a) => Math.min(SIZE[a] - 1, Math.max(0, v)))

    ids[id(i, j, k)] = positions.length / 3
    positions.push(...p); normals.push(nx, ny, nz); openness.push(1 - blocked)
    materials.push(field.materials[index(m[0], m[1], m[2])])
  }

  const quad = (flip: boolean, a: number, b: number, c: number, d: number) =>
    flip ? indices.push(a, c, b, a, d, c) : indices.push(a, b, c, a, c, d)
  for (let j = 0; j < CHUNK; j++) for (let k = 0; k < CHUNK; k++) for (let i = 0; i < CHUNK; i++) {
    const gi = start[0] + i, gj = start[1] + j, gk = start[2] + k
    const solid = field.sample(gi, gj, gk) < 0
    if (solid !== field.sample(gi + 1, gj, gk) < 0)
      quad(!solid, ids[id(i, j - 1, k - 1)], ids[id(i, j, k - 1)], ids[id(i, j, k)], ids[id(i, j - 1, k)])
    if (solid !== field.sample(gi, gj + 1, gk) < 0)
      quad(!solid, ids[id(i - 1, j, k - 1)], ids[id(i - 1, j, k)], ids[id(i, j, k)], ids[id(i, j, k - 1)])
    if (solid !== field.sample(gi, gj, gk + 1) < 0)
      quad(!solid, ids[id(i - 1, j - 1, k)], ids[id(i, j - 1, k)], ids[id(i, j, k)], ids[id(i - 1, j, k)])
  }
  return {
    positions: new Float32Array(positions), normals: new Float32Array(normals), materials: new Uint8Array(materials),
    openness: new Float32Array(openness), indices: new Uint32Array(indices),
  }
}
