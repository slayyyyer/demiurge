import { beforeAll, expect, test } from 'vitest'
import { CHUNK_COUNT, Field } from '../src/shared/field.ts'
import type { Vec3 } from '../src/shared/passage.ts'
import { applyShape } from '../src/shared/shapes.ts'
import { buildSurface } from '../src/viewer/surface.ts'
import { ball, bare } from './helpers.ts'

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]

/** All chunks joined, with vertices at equal positions made one. */
function weld(field: Field) {
  const ids = new Map<string, number>(), points: Vec3[] = [], normals: Vec3[] = [], openness: number[] = [], triangles: Vec3[] = []
  for (let c = 0; c < CHUNK_COUNT; c++) {
    const s = buildSurface(field, c)
    const local = Array.from({ length: s.positions.length / 3 }, (_, i) => {
      const p = [...s.positions.subarray(i * 3, i * 3 + 3)] as Vec3, key = p.join()
      if (!ids.has(key)) {
        ids.set(key, points.length); points.push(p); openness.push(s.openness[i])
        normals.push([...s.normals.subarray(i * 3, i * 3 + 3)] as Vec3)
      }
      return ids.get(key)!
    })
    for (let i = 0; i < s.indices.length; i += 3)
      triangles.push([local[s.indices[i]], local[s.indices[i + 1]], local[s.indices[i + 2]]])
  }
  return { points, normals, openness, triangles }
}

const middle: Vec3 = [0, 16, 0]
let alone: ReturnType<typeof weld>
beforeAll(() => {
  const air = new Field(); air.distances.fill(32767)
  applyShape(air, ball({ form: { kind: 'ball', radius: 6 }, at: middle }), 1, 1)
  alone = weld(air)
})

test('the surface is closed across chunk borders', () => {
  const uses = new Map<string, number>()
  for (const t of alone.triangles) for (let e = 0; e < 3; e++) {
    const key = [t[e], t[(e + 1) % 3]].sort((a, b) => a - b).join()
    uses.set(key, (uses.get(key) ?? 0) + 1)
  }
  expect(alone.triangles.length).toBeGreaterThan(1000)
  expect([...uses.values()].every(n => n === 2)).toBe(true)
})
test('vertices sit on the ball', () => {
  for (const p of alone.points) expect(Math.abs(Math.hypot(...sub(p, middle)) - 6)).toBeLessThan(0.3)
})
test('normals and winding face outward', () => {
  for (const t of alone.triangles) {
    const [a, b, c] = t.map(i => alone.points[i])
    expect(dot(cross(sub(b, a), sub(c, a)), sub(a, middle))).toBeGreaterThan(0)
  }
  alone.points.forEach((p, i) => expect(dot(alone.normals[i], sub(p, middle)) / 6).toBeGreaterThan(0.95))
})
test('empty chunks give empty surfaces', () => {
  expect(buildSurface(bare(), CHUNK_COUNT - 1).indices.length).toBe(0)
})
test('a crease is less open than a peak', () => {
  const f = bare()
  applyShape(f, ball({ form: { kind: 'column', radius: 4, height: 10 }, at: [0, 2, 0] }), 1, 1)
  const all = weld(f)
  const near = (p: Vec3) => all.openness[all.points.reduce((best, q, i) => Math.hypot(...sub(q, p)) < Math.hypot(...sub(all.points[best], p)) ? i : best, 0)]
  expect(near([4.2, 2.2, 0])).toBeLessThan(near([0, 12, 0]) - 0.15)
})
