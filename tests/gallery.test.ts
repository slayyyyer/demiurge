import { expect, test } from 'vitest'
import { minds } from '../rehearsal/minds.ts'
import type { Recording } from '../rehearsal/run.ts'
import { scenes } from '../rehearsal/scenes.ts'
import { blindOrder, sceneIds, tally } from '../src/viewer/blind.ts'
import { ball } from './helpers.ts'

// Made-up names, so these tests don't depend on the lineup; the real lineup is checked on its own below.
const ids = ['one', 'two', 'three']

test('the page knows the same scenes as the rehearsal', () => {
  expect(sceneIds).toEqual(scenes.map(s => s.id))
})

test('the order is the same every time, and has everyone in it', () => {
  for (const scene of sceneIds) {
    expect(blindOrder(scene, ids)).toEqual(blindOrder(scene, [...ids].reverse()))
    expect([...blindOrder(scene, ids)].sort()).toEqual([...ids].sort())
  }
})

test('nobody keeps one letter throughout, even when only two models answered', () => {
  for (const group of [ids, ids.slice(0, 2), ids.slice(1), [ids[0], ids[2]]]) for (const id of group)
    expect(new Set(sceneIds.map(s => blindOrder(s, group).indexOf(id))).size).toBeGreaterThan(1)
})

test('each model takes each letter equally often, so no letter gives it away', () => {
  for (const group of [ids, ids.slice(0, 2), minds.map(m => m.id)]) for (const id of group) for (let letter = 0; letter < group.length; letter++)
    expect(sceneIds.filter(s => blindOrder(s, group)[letter] === id)).toHaveLength(sceneIds.length / group.length)
})

test('with two models the letters do not simply take turns', () => {
  const two = ids.slice(0, 2), firsts = sceneIds.map(s => blindOrder(s, two)[0])
  expect(firsts.some((id, i) => i > 0 && id === firsts[i - 1])).toBe(true)
})

test('the results average marks, time and refusals for each model', () => {
  const made = (scene: string, mind: string, seconds: number, refused: number): Recording =>
    ({ scene, mind, passage: { intent: '', steps: [ball(), ball(), ball()] }, refused: Array(refused).fill({ index: 0, reason: '' }), seconds, tokens: 10 })
  const marks = { 'anger--qwen': 4, 'genesis--qwen': 3, 'genesis--gemini': 2 }
  expect(tally([made('anger', 'qwen', 10, 1), made('genesis', 'qwen', 20, 1), made('genesis', 'gemini', 5, 0)], marks)).toEqual([
    { mind: 'qwen', mark: 3.5, answers: 2, seconds: 15, refused: 0.25 },
    { mind: 'gemini', mark: 2, answers: 1, seconds: 5, refused: 0 },
  ])
})
