import { noise } from './noise.ts'
import type { Vec3 } from './passage.ts'

export type Box = { min: Vec3; max: Vec3 }

/** The clay grid: 256 x 96 x 256 samples, half a metre apart. */
export const SIZE: Vec3 = [256, 96, 256]
export const CELL = 0.5
export const ORIGIN: Vec3 = [-64, -16, -64]
export const CHUNK = 32
export const CHUNKS: Vec3 = [8, 3, 8]
export const CHUNK_COUNT = 192
/** Distances are exact within this many metres of a surface, and clamped beyond it. */
export const BAND = 8
const SCALE = 32767 / BAND

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v)
export const index = (i: number, j: number, k: number) => i + SIZE[0] * (k + SIZE[2] * j)
export const pack = (metres: number) => Math.round(clamp(metres, -BAND, BAND) * SCALE)
export const unpack = (stored: number) => stored / SCALE
/** Position in metres of sample i on an axis. */
export const coord = (axis: number, i: number) => ORIGIN[axis] + (i + 0.5) * CELL

/** Inclusive sample ranges covered by a box, or null when it misses the world. */
export function cellsIn(box: Box): { lo: Vec3; hi: Vec3 } | null {
  const lo: Vec3 = [0, 0, 0], hi: Vec3 = [0, 0, 0]
  for (let a = 0; a < 3; a++) {
    lo[a] = Math.max(0, Math.floor((box.min[a] - ORIGIN[a]) / CELL - 0.5))
    hi[a] = Math.min(SIZE[a] - 1, Math.ceil((box.max[a] - ORIGIN[a]) / CELL - 0.5))
    if (!(lo[a] <= hi[a])) return null
  }
  return { lo, hi }
}

export class Field {
  readonly distances = new Int16Array(SIZE[0] * SIZE[1] * SIZE[2])
  readonly materials = new Uint8Array(SIZE[0] * SIZE[1] * SIZE[2])

  /** Distance at a sample, in metres. Samples past the edge repeat the edge. */
  sample(i: number, j: number, k: number): number {
    return this.distances[index(clamp(i, 0, SIZE[0] - 1), clamp(j, 0, SIZE[1] - 1), clamp(k, 0, SIZE[2] - 1))] / SCALE
  }

  distanceAt(p: Vec3): number {
    const x = (p[0] - ORIGIN[0]) / CELL - 0.5, y = (p[1] - ORIGIN[1]) / CELL - 0.5, z = (p[2] - ORIGIN[2]) / CELL - 0.5
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z)
    const u = x - i, v = y - j, w = z - k
    const row = (jj: number, kk: number) => this.sample(i, jj, kk) * (1 - u) + this.sample(i + 1, jj, kk) * u
    return (row(j, k) * (1 - v) + row(j + 1, k) * v) * (1 - w) + (row(j, k + 1) * (1 - v) + row(j + 1, k + 1) * v) * w
  }

  materialAt(p: Vec3): number {
    const c = p.map((v, a) => clamp(Math.round((v - ORIGIN[a]) / CELL - 0.5), 0, SIZE[a] - 1))
    return this.materials[index(c[0], c[1], c[2])]
  }

  clone(): Field {
    const f = new Field()
    f.distances.set(this.distances)
    f.materials.set(this.materials)
    return f
  }

  copyFrom(other: Field, box: Box): void {
    const cells = cellsIn(box)
    if (!cells) return
    const { lo, hi } = cells
    for (let j = lo[1]; j <= hi[1]; j++) for (let k = lo[2]; k <= hi[2]; k++) {
      const from = index(lo[0], j, k), to = index(hi[0], j, k) + 1
      this.distances.set(other.distances.subarray(from, to), from)
      this.materials.set(other.materials.subarray(from, to), from)
    }
  }

  /** Every chunk whose surface could change when the samples in this box change. */
  chunksTouching(box: Box): number[] {
    const cells = cellsIn(box)
    if (!cells) return []
    const lo = cells.lo.map(v => Math.max(0, Math.floor((v - 1) / CHUNK)))
    const hi = cells.hi.map((v, a) => Math.min(CHUNKS[a] - 1, Math.floor((v + 1) / CHUNK)))
    const found: number[] = []
    for (let y = lo[1]; y <= hi[1]; y++) for (let z = lo[2]; z <= hi[2]; z++) for (let x = lo[0]; x <= hi[0]; x++)
      found.push(x + CHUNKS[0] * (z + CHUNKS[2] * y))
    return found
  }
}

const smoothstep = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }

/** A low bare disc, 2 m above the sea, sloping softly to the sea bed. */
export function makeBareIsland(): Field {
  const f = new Field()
  const top = (x: number, z: number) => {
    const r = Math.hypot(x, z) + 5 * noise(x * 0.06, 3.1, z * 0.06)
    return 2 - 13 * smoothstep(38, 66, r) + 0.35 * noise(x * 0.11, 9.7, z * 0.11)
  }
  for (let k = 0; k < SIZE[2]; k++) for (let i = 0; i < SIZE[0]; i++) {
    const x = coord(0, i), z = coord(2, k), h = top(x, z)
    const slope = Math.hypot(top(x + 0.5, z) - top(x - 0.5, z), top(x, z + 0.5) - top(x, z - 0.5), 1)
    for (let j = 0; j < SIZE[1]; j++) f.distances[index(i, j, k)] = pack((coord(1, j) - h) / slope)
  }
  return f
}
