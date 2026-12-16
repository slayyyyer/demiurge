import { CELL, CHUNK, CHUNKS, coord, index, SIZE, type Field } from '../shared/field.ts'
import type { Vec3 } from '../shared/passage.ts'

export type Surface = {
  positions: Float32Array; normals: Float32Array; materials: Uint8Array; openness: Float32Array; indices: Uint32Array
}

const PAD = CHUNK + 2
/** The chunk's own samples plus one on each side, copied out so scanning them is cheap. */
const near = new Float32Array(PAD * PAD * PAD)
const nearAt = (i: number, j: number, k: number) => i + 1 + PAD * (k + 1 + PAD * (j + 1))
const CORNERS = Array.from({ length: 8 }, (_, c) => (c & 1) + PAD * ((c >> 2) + PAD * ((c >> 1) & 1)))
const corner = new Float64Array(8)
const ids = new Int32Array(PAD * PAD * PAD)

/**
 * Surface nets: one vertex in every cube the surface passes through, joined
 * across every grid edge it crosses. A chunk also builds the cubes just before
 * its border, and only joins edges that start inside it, so neighbours meet
 * exactly with nothing missing and nothing doubled.
 */
export function buildSurface(field: Field, chunk: number): Surface {
  const si = (chunk % CHUNKS[0]) * CHUNK
  const sj = Math.floor(chunk / (CHUNKS[0] * CHUNKS[2])) * CHUNK
  const sk = (Math.floor(chunk / CHUNKS[0]) % CHUNKS[2]) * CHUNK
  const positions: number[] = [], normals: number[] = [], materials: number[] = [], openness: number[] = [], indices: number[] = []
  const packed = (): Surface => ({
    positions: new Float32Array(positions), normals: new Float32Array(normals), materials: new Uint8Array(materials),
    openness: new Float32Array(openness), indices: new Uint32Array(indices),
  })

  let solids = 0
  for (let j = -1, at = 0; j <= CHUNK; j++) for (let k = -1; k <= CHUNK; k++) for (let i = -1; i <= CHUNK; i++, at++)
    if ((near[at] = field.sample(si + i, sj + j, sk + k)) < 0) solids++
  if (solids === 0 || solids === near.length) return packed()

  for (let j = -1; j < CHUNK; j++) for (let k = -1; k < CHUNK; k++) for (let i = -1; i < CHUNK; i++) {
    const at = nearAt(i, j, k)
    let inside = 0
    for (let c = 0; c < 8; c++) if ((corner[c] = near[at + CORNERS[c]]) < 0) inside++
    if (inside === 0 || inside === 8) continue

    // The vertex is the average of the points where the surface crosses the cube's edges.
    let x = 0, y = 0, z = 0, crossings = 0
    for (let a = 0; a < 8; a++) for (let bit = 1; bit < 8; bit <<= 1) {
      const b = a | bit
      if (a === b || corner[a] < 0 === corner[b] < 0) continue
      const t = corner[a] / (corner[a] - corner[b])
      x += (a & 1) + (bit === 1 ? t : 0); y += ((a >> 1) & 1) + (bit === 2 ? t : 0); z += (a >> 2) + (bit === 4 ? t : 0)
      crossings++
    }
    const p: Vec3 = [coord(0, si + i) + (x / crossings) * CELL, coord(1, sj + j) + (y / crossings) * CELL, coord(2, sk + k) + (z / crossings) * CELL]

    let nx = field.distanceAt([p[0] + CELL, p[1], p[2]]) - field.distanceAt([p[0] - CELL, p[1], p[2]])
    let ny = field.distanceAt([p[0], p[1] + CELL, p[2]]) - field.distanceAt([p[0], p[1] - CELL, p[2]])
    let nz = field.distanceAt([p[0], p[1], p[2] + CELL]) - field.distanceAt([p[0], p[1], p[2] - CELL])
    const length = Math.hypot(nx, ny, nz) || 1
    nx /= length; ny /= length; nz /= length

    // Look outward at three distances: the nearer other clay is, the less sky this spot sees.
    const blockedAt = (reach: number) =>
      Math.min(1, Math.max(0, 1 - field.distanceAt([p[0] + nx * reach, p[1] + ny * reach, p[2] + nz * reach]) / reach))
    const open = 1 - 0.5 * blockedAt(1) - 0.3 * blockedAt(2) - 0.2 * blockedAt(4)

    let deepest = 0
    for (let c = 1; c < 8; c++) if (corner[c] < corner[deepest]) deepest = c
    const inGrid = (v: number, axis: number) => Math.min(SIZE[axis] - 1, Math.max(0, v))

    ids[at] = positions.length / 3
    positions.push(p[0], p[1], p[2]); normals.push(nx, ny, nz); openness.push(open)
    materials.push(field.materials[index(inGrid(si + i + (deepest & 1), 0), inGrid(sj + j + ((deepest >> 1) & 1), 1), inGrid(sk + k + (deepest >> 2), 2))])
  }

  const quad = (flip: boolean, a: number, b: number, c: number, d: number) =>
    flip ? indices.push(a, c, b, a, d, c) : indices.push(a, b, c, a, c, d)
  const I = 1, K = PAD, J = PAD * PAD
  for (let j = 0; j < CHUNK; j++) for (let k = 0; k < CHUNK; k++) for (let i = 0; i < CHUNK; i++) {
    const at = nearAt(i, j, k), solid = near[at] < 0
    if (solid !== near[at + I] < 0) quad(!solid, ids[at - J - K], ids[at - K], ids[at], ids[at - J])
    if (solid !== near[at + J] < 0) quad(!solid, ids[at - I - K], ids[at - I], ids[at], ids[at - K])
    if (solid !== near[at + K] < 0) quad(!solid, ids[at - I - J], ids[at - J], ids[at], ids[at - I])
  }
  return packed()
}
