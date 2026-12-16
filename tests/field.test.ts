import { expect, test } from 'vitest'
import { makeBareIsland } from '../src/shared/field.ts'
import { applyShape } from '../src/shared/shapes.ts'
import { ball, bare, sameClay } from './helpers.ts'

test('bare island is solid below and empty above', () => {
  const f = makeBareIsland()
  expect(f.distanceAt([0, 0, 0])).toBeLessThan(0)
  expect(f.distanceAt([0, 5, 0])).toBeGreaterThan(0)
  expect(f.distanceAt([60, 1, 0])).toBeGreaterThan(0)
})
test('copyFrom restores a region exactly', () => {
  const clean = bare(), f = clean.clone()
  const changed = applyShape(f, ball({ softness: 3, roughness: 1 }), 3, 1)
  expect(sameClay(f, clean)).toBe(false)
  f.copyFrom(clean, changed)
  expect(sameClay(f, clean)).toBe(true)
})
test('a ball in the middle touches the chunks around it and no others', () => {
  const f = bare()
  expect(f.chunksTouching({ min: [1, 1, 1], max: [2, 2, 2] })).toHaveLength(1)
  expect(f.chunksTouching({ min: [-99, -99, -99], max: [99, 99, 99] })).toHaveLength(192)
  expect(f.chunksTouching({ min: [200, 0, 0], max: [210, 1, 1] })).toHaveLength(0)
})
