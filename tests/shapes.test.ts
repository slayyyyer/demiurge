import { expect, test } from 'vitest'
import type { Form } from '../src/shared/passage.ts'
import { applyShape, formDistance } from '../src/shared/shapes.ts'
import { ball, bare, sameClay } from './helpers.ts'

test('a ball has its surface at its radius and its own material', () => {
  const f = bare(); applyShape(f, ball(), 3, 1)
  expect(f.distanceAt([4, 15, 0])).toBeCloseTo(0, 1)
  expect(f.materialAt([0, 15, 0])).toBe(3)
})
test('softness does not fatten a shape that stands clear of everything', () => {
  const f = bare(); applyShape(f, ball({ at: [0, 20, 0], softness: 6 }), 3, 1)
  expect(f.distanceAt([0, 24, 0])).toBeCloseTo(0, 1)
})
test('carving removes clay', () => {
  const f = bare(); applyShape(f, ball({ mode: 'carve', at: [0, 2, 0] }), 0, 1)
  expect(f.distanceAt([0, 0, 0])).toBeGreaterThan(0)
})
test('an arch has an opening and two legs', () => {
  const arch: Form = { kind: 'arch', width: 12, height: 10, thickness: 2 }
  expect(formDistance(arch, [0, 3, 0])).toBeGreaterThan(0)
  expect(formDistance(arch, [5, 3, 0])).toBeLessThan(0)
  expect(formDistance(arch, [-5, 3, 0])).toBeLessThan(0)
  expect(formDistance(arch, [0, 9, 0])).toBeLessThan(0)
})
test('a column rises out of the ground', () => {
  const half = bare()
  applyShape(half, ball({ form: { kind: 'column', radius: 2, height: 10 }, at: [0, 2, 0] }), 1, 0.5)
  expect(half.distanceAt([0, 6, 0])).toBeLessThan(0)
  expect(half.distanceAt([0, 9, 0])).toBeGreaterThan(0)
})
test('a half-risen column in the air does not hang below its base', () => {
  const f = bare()
  applyShape(f, ball({ form: { kind: 'column', radius: 2, height: 10 }, at: [0, 18, 0] }), 1, 0.5)
  expect(f.distanceAt([0, 15, 0])).toBeGreaterThan(0)
})
test('a path grows along its length', () => {
  const form: Form = { kind: 'path', points: [[-10, 0, 0], [10, 0, 0]], thickness: 2 }
  const f = bare(); applyShape(f, ball({ form }), 1, 0.5)
  expect(f.distanceAt([-8, 15, 0])).toBeLessThan(0)
  expect(f.distanceAt([8, 15, 0])).toBeGreaterThan(0)
})
test('repeats step along and turn', () => {
  const f = bare()
  applyShape(f, ball({ form: { kind: 'ball', radius: 2 }, repeat: { count: 3, offset: [10, 0, 0], turn: 90 } }), 1, 1)
  expect(f.distanceAt([0, 15, 0])).toBeLessThan(0)
  expect(f.distanceAt([10, 15, 0])).toBeLessThan(0)
  expect(f.distanceAt([20, 15, 0])).toBeGreaterThan(0)
})
test('no growth changes nothing', () => {
  const f = bare(); applyShape(f, ball(), 1, 0)
  expect(sameClay(f, bare())).toBe(true)
})
test('shapes over the edge are clipped, not fatal', () => {
  const f = bare()
  expect(() => applyShape(f, ball({ at: [63, 0, 63] }), 1, 1)).not.toThrow()
  expect(() => applyShape(f, ball({ at: [900, 0, 0] }), 1, 1)).not.toThrow()
})
