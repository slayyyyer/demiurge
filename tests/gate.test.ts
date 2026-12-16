import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'
import { checkPassage } from '../src/shared/gate.ts'
import { Player } from '../src/shared/player.ts'
import type { ShapeStep, Step } from '../src/shared/passage.ts'
import { ball } from './helpers.ts'

const ballOf = (radius: number) => ball({ form: { kind: 'ball', radius } })
const form = (f: ShapeStep['form']) => ball({ form: f })
const coloured = (color: string): Step => ({ verb: 'substance', name: 'glass', color, shine: 1, glow: 0 })
const speaking = (words: string): Step => ({ verb: 'speak', start: 0, words })
const sky = (over: object): Step =>
  ({ verb: 'sky', sunHeight: 10, sunDirection: 0, sunColor: '#ffffff', skyColor: '#000000', fog: 0.5, start: 0, duration: 10, ...over })
const good = speaking('Still here.')

test('a good passage passes untouched', () => {
  const first = JSON.parse(readFileSync('public/passages/first-arch.json', 'utf8'))
  expect(checkPassage(first)).toEqual({ passage: first, refused: [] })
})

const bad: [string, unknown, string][] = [
  ['no size', ballOf(0), 'radius must be 1 to 40'],
  ['negative size', ballOf(-3), 'radius must be 1 to 40'],
  ['size that is not a number', ballOf(NaN), 'radius'],
  ['huge size', ballOf(5000), 'radius must be 1 to 40'],
  ['thick ring', form({ kind: 'ring', radius: 5, thickness: 11 }), 'thickness must be 1 to 10'],
  ['tall column', form({ kind: 'column', radius: 2, height: 41 }), 'height must be 1 to 40'],
  ['path with one point', form({ kind: 'path', points: [[0, 0, 0]], thickness: 2 }), 'points must be 2 to 12'],
  ['single repeat', ball({ repeat: { count: 1, offset: [1, 0, 0], turn: 0 } }), 'count must be 2 to 24'],
  ['half a repeat', ball({ repeat: { count: 2.5, offset: [1, 0, 0], turn: 0 } }), 'whole number'],
  ['too soft', ball({ softness: 7 }), 'softness must be 0 to 6'],
  ['too rough', ball({ roughness: 1.1 }), 'roughness must be 0 to 1'],
  ['unknown substance', ball({ substance: 'moonstone' }), 'moonstone has not been invented'],
  ['far away', ball({ at: [500, 0, 0] }), 'outside the world'],
  ['long speech', speaking('x'.repeat(81)), '80 characters'],
  ['empty speech', speaking('  '), '80 characters'],
  ['named color', coloured('red'), '#rrggbb'],
  ['named sun color', sky({ sunColor: 'gold' }), '#rrggbb'],
  ['second clay', { ...coloured('#ffffff') as object, name: 'clay' }, 'clay already exists'],
  ['low sun', sky({ sunHeight: -21 }), 'sunHeight must be -20 to 90'],
  ['thick fog', sky({ fog: 2 }), 'fog must be 0 to 1'],
  ['too late', ball({ start: 590, duration: 20 }), '600 seconds'],
  ['before the beginning', ball({ start: -5 }), '600 seconds'],
  ['too quick', ball({ duration: 4 }), 'at least 5 seconds'],
  ['unknown verb', { verb: 'destroy' }, 'verb'],
  ['not a step', null, 'instruction'],
]
test.each(bad)('refuses %s and keeps the rest', (_, step, reason) => {
  const { passage, refused } = checkPassage({ intent: 'x', steps: [good, step, ball()] })
  expect(passage.steps).toEqual([good, ball()])
  expect(refused).toHaveLength(1)
  expect(refused[0].index).toBe(1)
  expect(refused[0].reason).toContain(reason)
})

test('a thirteenth step is refused', () => {
  const { passage, refused } = checkPassage({ intent: 'x', steps: Array(13).fill(good) })
  expect(passage.steps).toHaveLength(12)
  expect(refused).toEqual([{ index: 12, reason: expect.stringContaining('at most 12') }])
})

test('a substance from a refused or later step cannot be used', () => {
  const glass = ball({ substance: 'glass' })
  expect(checkPassage({ intent: 'x', steps: [coloured('red'), glass] }).refused).toHaveLength(2)
  expect(checkPassage({ intent: 'x', steps: [glass, coloured('#ffffff')] }).refused.map(r => r.index)).toEqual([0])
  expect(checkPassage({ intent: 'x', steps: [coloured('#ffffff'), glass] }).refused).toEqual([])
})

test('a step that would move too much clay is refused, and a generous one is not', () => {
  const many = (radius: number, count: number) => ball({ form: { kind: 'ball', radius }, repeat: { count, offset: [2, 0, 0], turn: 0 } })
  const { refused } = checkPassage({ intent: 'x', steps: [many(40, 24), many(5, 24), many(12, 8)] })
  expect(refused).toEqual([{ index: 0, reason: expect.stringContaining('too much clay') }])
})

test('the limits themselves are allowed', () => {
  const steps = [ballOf(1), ballOf(40), sky({ sunHeight: -20 }), sky({ sunHeight: 90 }), ball({ start: 590, duration: 10 }), speaking('x'.repeat(80))]
  expect(checkPassage({ intent: 'x', steps }).refused).toEqual([])
})

test('a shape partly outside the world is allowed, and plays', () => {
  const { passage, refused } = checkPassage({ intent: 'x', steps: [ball({ at: [64, 2, 0] })] })
  expect(refused).toEqual([])
  expect(() => new Player(passage).seek(10)).not.toThrow()
})

test.each([null, 'hello', {}, [], undefined, { intent: 'x', steps: 'none' }])('something that is not a passage: %j', input => {
  const { passage, refused } = checkPassage(input)
  expect(passage.steps).toEqual([])
  expect(refused).toEqual([{ index: -1, reason: expect.any(String) }])
})
