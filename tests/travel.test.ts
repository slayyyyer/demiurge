import { expect, test } from 'vitest'
import { Field } from '../src/shared/field.ts'
import { applyShape } from '../src/shared/shapes.ts'
import { LastClay, MOST_TRAVEL } from '../src/viewer/travel.ts'
import { bare, ball } from './helpers.ts'

const grown = (radius: number) => {
  const f = bare(), box = applyShape(f, ball({ form: { kind: 'ball', radius } }), 1, 1)
  return { f, chunks: f.chunksTouching(box) }
}
const remember = (f: Field, chunks: number[]) => { const last = new LastClay(); last.remember(f, chunks); return last }

test('clay that grew by half a metre travelled half a metre outward', () => {
  const small = grown(4), big = grown(4.5)
  expect(remember(small.f, small.chunks).travelTo(big.f, [4.5, 15, 0])).toBeCloseTo(0.5, 1)
})
test('clay that shrank travelled inward', () => {
  const small = grown(4), big = grown(4.5)
  expect(remember(big.f, big.chunks).travelTo(small.f, [4, 15, 0])).toBeCloseTo(-0.5, 1)
})
test('clay that stayed put has not travelled', () => {
  const { f, chunks } = grown(4)
  expect(remember(f, chunks).travelTo(f, [4, 15, 0])).toBe(0)
})
test('clay that appears from nothing only slides a little', () => {
  const { f, chunks } = grown(4)
  expect(remember(bare(), chunks).travelTo(f, [0, 19, 0])).toBe(MOST_TRAVEL)
})
