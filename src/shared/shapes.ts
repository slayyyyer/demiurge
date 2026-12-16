import { BAND, cellsIn, coord, index, pack, unpack, type Box, type Field } from './field.ts'
import { noise } from './noise.ts'
import type { Form, ShapeStep, Vec3 } from './passage.ts'

/** How far standing forms reach below their base, so they meet uneven ground. */
const ROOTS = 1.5
/** Clay this close to a shape gets true distances, which light and blending rely on. */
const REACH = 5

const STANDING = new Set<Form['kind']>(['block', 'column', 'cone', 'mound', 'arch'])
const heightOf = (f: Form) => ('height' in f ? f.height : 0)

function turned(v: Vec3, degrees: number): Vec3 {
  const a = (degrees * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a)
  return [v[0] * c + v[2] * s, v[1], v[2] * c - v[0] * s]
}

/** Distance from a point to a form sitting at the origin, unturned and fully grown. Negative inside. */
export function formDistance(form: Form, [x, y, z]: Vec3): number {
  switch (form.kind) {
    case 'ball': return Math.hypot(x, y, z) - form.radius
    case 'block': {
      const round = 0.35
      const qx = Math.abs(x) - form.width / 2 + round, qy = Math.abs(y - form.height / 2) - form.height / 2 + round
      const qz = Math.abs(z) - form.depth / 2 + round
      return Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qy, qz), 0) - round
    }
    case 'column': {
      const side = Math.hypot(x, z) - form.radius, cap = Math.abs(y - form.height / 2) - form.height / 2
      return Math.hypot(Math.max(side, 0), Math.max(cap, 0)) + Math.min(Math.max(side, cap), 0)
    }
    case 'cone': {
      const length = Math.hypot(form.radius, form.height)
      return Math.max(((Math.hypot(x, z) - form.radius) * form.height + y * form.radius) / length, -y)
    }
    case 'mound': {
      const r = Math.hypot(x, z), R = form.radius
      if (r >= R) return Math.hypot(r - R, y)
      const q = 1 - (r * r) / (R * R), slope = (4 * form.height * q * r) / (R * R)
      return Math.max((y - form.height * q * q) / Math.hypot(1, slope), -y)
    }
    case 'ring': return Math.hypot(Math.hypot(x, y) - form.radius, z) - form.thickness / 2
    case 'arch': {
      const half = form.thickness / 2, rx = Math.max(form.width / 2 - half, 0.01)
      const spring = Math.max(0, form.height - form.width / 2), ry = Math.max(form.height - spring - half, 0.01)
      const across = y > spring ? Math.abs(Math.hypot(x, ((y - spring) * rx) / ry) - rx) : Math.abs(Math.abs(x) - rx)
      const round = Math.min(0.4, half), qa = across - half + round, qz = Math.abs(z) - half + round
      return Math.max(Math.hypot(Math.max(qa, 0), Math.max(qz, 0)) + Math.min(Math.max(qa, qz), 0) - round, -y)
    }
    case 'path': {
      let best = Infinity
      for (let i = 0; i + 1 < form.points.length; i++) {
        const a = form.points[i], b = form.points[i + 1]
        const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2]
        const px = x - a[0], py = y - a[1], pz = z - a[2]
        const t = Math.min(1, Math.max(0, (px * dx + py * dy + pz * dz) / (dx * dx + dy * dy + dz * dz || 1)))
        best = Math.min(best, Math.hypot(px - dx * t, py - dy * t, pz - dz * t))
      }
      return best - form.thickness / 2
    }
  }
}

function partOfPath(form: Extract<Form, { kind: 'path' }>, growth: number): Form {
  const lengths = form.points.slice(1).map((p, i) => Math.hypot(...p.map((v, a) => v - form.points[i][a])))
  let left = lengths.reduce((a, b) => a + b, 0) * growth
  const points: Vec3[] = [form.points[0]]
  for (let i = 0; i < lengths.length && left > 0; i++) {
    const t = Math.min(1, left / (lengths[i] || 1)), a = form.points[i], b = form.points[i + 1]
    points.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t])
    left -= lengths[i]
  }
  return { ...form, points }
}

/** Distance to one copy of a shape at a point in the world, part-way through growing. */
function grownDistance(step: ShapeStep, growth: number): (x: number, y: number, z: number) => number {
  const { at, mode } = step, a = (-step.turn * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a)
  const form = step.form.kind === 'path' && growth < 1 ? partOfPath(step.form, growth) : step.form
  const standing = STANDING.has(form.kind), rising = standing && mode === 'add'
  const scale = rising || form.kind === 'path' ? 1 : growth
  const sunk = rising ? (1 - growth) * heightOf(form) : 0
  return (wx, wy, wz) => {
    const ox = wx - at[0], oy = wy - at[1], oz = wz - at[2]
    const x = ox * c + oz * s, z = oz * c - ox * s
    if (!rising) return formDistance(form, [x / scale, oy / scale, z / scale]) * scale
    const y = oy + sunk
    return Math.max(formDistance(form, [x, y < 0 ? Math.min(0, y + ROOTS) : y, z]), -(oy + ROOTS))
  }
}

/** The separate copies a repeating step makes, in the order they appear. */
export function copiesOf(step: ShapeStep): ShapeStep[] {
  if (!step.repeat) return [step]
  const copies: ShapeStep[] = []
  let at = step.at, turn = step.turn
  for (let i = 0; i < step.repeat.count; i++) {
    copies.push({ ...step, at, turn, repeat: null })
    const move = turned(step.repeat.offset, turn - step.turn)
    at = [at[0] + move[0], at[1] + move[1], at[2] + move[2]]
    turn += step.repeat.turn
  }
  return copies
}

/** How grown copy i is when the whole step is at `growth`. Each starts as the one before is half grown. */
export function copyGrowth(i: number, count: number, growth: number): number {
  return Math.min(1, Math.max(0, (growth * (count + 1) - i) / 2))
}

function copyBounds(step: ShapeStep): Box {
  const f = step.form
  let lo: Vec3, hi: Vec3
  if (f.kind === 'ball') { lo = [-f.radius, -f.radius, -f.radius]; hi = [f.radius, f.radius, f.radius] }
  else if (f.kind === 'ring') { const r = f.radius + f.thickness / 2; lo = [-r, -r, -r]; hi = [r, r, r] }
  else if (f.kind === 'path') {
    const t = f.thickness / 2, all = f.points.map(p => turned(p, step.turn))
    lo = [0, 1, 2].map(a => Math.min(...all.map(p => p[a])) - t) as Vec3
    hi = [0, 1, 2].map(a => Math.max(...all.map(p => p[a])) + t) as Vec3
  } else {
    const r = f.kind === 'block' ? Math.hypot(f.width, f.depth) / 2 : f.kind === 'arch' ? Math.hypot(f.width, f.thickness) / 2 : f.radius
    lo = [-r, -ROOTS, -r]; hi = [r, f.height, r]
  }
  return { min: lo.map((v, a) => v + step.at[a]) as Vec3, max: hi.map((v, a) => v + step.at[a]) as Vec3 }
}

export const joined = (a: Box, b: Box): Box => ({
  min: a.min.map((v, i) => Math.min(v, b.min[i])) as Vec3, max: a.max.map((v, i) => Math.max(v, b.max[i])) as Vec3,
})

/** The space the finished shape fills, all copies included. */
export const shapeBounds = (step: ShapeStep): Box => copiesOf(step).map(copyBounds).reduce(joined)

const bumps = (x: number, y: number, z: number) =>
  noise(x * 0.3, y * 0.3, z * 0.3) * 0.6 + noise(x * 0.7 + 17, y * 0.7, z * 0.7) * 0.28 + noise(x * 1.4, y * 1.4 + 31, z * 1.4) * 0.12

/** Presses a shape into the clay. Returns the region that may have changed. */
export function applyShape(field: Field, step: ShapeStep, material: number, growth: number): Box {
  const copies = copiesOf(step)
  let changed: Box | null = null
  copies.forEach((copy, i) => {
    const box = applyCopy(field, copy, material, step.repeat ? copyGrowth(i, copies.length, growth) : growth)
    changed = changed ? joined(changed, box) : box
  })
  return changed!
}

/** The space one copy can change, including the clay it blends with. */
function affected(step: ShapeStep): Box {
  const margin = Math.max(step.softness, REACH) + step.roughness * 1.5, { min, max } = copyBounds(step)
  return { min: min.map(v => v - margin) as Vec3, max: max.map(v => v + margin) as Vec3 }
}

/** How many cells a step works through each time it's drawn, all copies counted. */
export const shapeCost = (step: ShapeStep): number => copiesOf(step).reduce((sum, copy) => {
  const cells = cellsIn(affected(copy))
  return cells ? sum + cells.hi.reduce((size, hi, a) => size * (hi - cells.lo[a] + 1), 1) : sum
}, 0)

export function applyCopy(field: Field, step: ShapeStep, material: number, growth: number): Box {
  const box = affected(step)
  const cells = cellsIn(box)
  if (!cells || !(growth > 0)) return box
  const { lo, hi } = cells, distanceTo = grownDistance(step, Math.min(1, growth))
  const k = step.softness, rough = step.roughness * 1.5, adding = step.mode === 'add'
  for (let j = lo[1]; j <= hi[1]; j++) {
    const y = coord(1, j)
    for (let kk = lo[2]; kk <= hi[2]; kk++) {
      const z = coord(2, kk)
      for (let i = lo[0], at = index(lo[0], j, kk); i <= hi[0]; i++, at++) {
        const x = coord(0, i)
        let d = distanceTo(x, y, z)
        if (d > BAND) continue
        if (rough && Math.abs(d) < 3) d += bumps(x, y, z) * rough
        // Carving is adding to the empty space, so both use one smooth minimum.
        const here = adding ? unpack(field.distances[at]) : -unpack(field.distances[at])
        const h = k > 0 ? Math.max(k - Math.abs(here - d), 0) / k : 0
        const blended = Math.min(here, d) - (h * h * k) / 4
        if (blended >= here) continue
        field.distances[at] = pack(adding ? blended : -blended)
        if (adding && d < here) field.materials[at] = material
      }
    }
  }
  return box
}
