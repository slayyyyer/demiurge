import { expect, test } from 'vitest'
import { readFileSync } from 'node:fs'
import { PassageSchema } from '../src/shared/passage.ts'
import { Player } from '../src/shared/player.ts'
import { ball, bare, sameClay } from './helpers.ts'

const arch = PassageSchema.parse(JSON.parse(readFileSync('public/passages/first-arch.json', 'utf8')))

test('seeking in small steps matches one jump', () => {
  const slow = new Player(arch); for (let t = 0; t <= 300; t += 10) slow.seek(t)
  const fast = new Player(arch); fast.seek(300)
  expect(sameClay(slow.field, fast.field)).toBe(true)
}, 30_000)
test('overlapping steps that end out of order match one jump', () => {
  const passage = { intent: '', steps: [ball({ softness: 4, duration: 100 }), ball({ at: [5, 15, 0], softness: 4, start: 10, duration: 10 })] }
  const slow = new Player(passage); for (let t = 0; t <= 100; t += 5) slow.seek(t)
  const fast = new Player(passage); fast.seek(100)
  expect(sameClay(slow.field, fast.field)).toBe(true)
})
test('seeking backward undoes the work', () => {
  const p = new Player(arch); p.seek(120); p.seek(0)
  expect(sameClay(p.field, bare())).toBe(true)
})
test('only chunks near the work are rebuilt, and none when nothing moves', () => {
  const p = new Player({ intent: '', steps: [ball({ duration: 10 })] })
  expect(p.seek(0).chunks).toHaveLength(192)
  const during = p.seek(5).chunks.length
  expect(during).toBeGreaterThan(0); expect(during).toBeLessThan(40)
  p.seek(10)
  expect(p.seek(11).chunks).toHaveLength(0)
})
test('words appear at their time', () => {
  const p = new Player(arch)
  expect(p.seek(7).words).toBeNull()
  expect(p.seek(8).words).toBe('Too flat here.')
  expect(p.seek(295).words).toBe('There.')
})
test('the sky moves from one state to the next', () => {
  const p = new Player(arch)
  expect(p.seek(100).sky.sunHeight).toBeCloseTo(14)
  const halfway = p.seek(240).sky.sunHeight
  expect(halfway).toBeLessThan(14); expect(halfway).toBeGreaterThan(5)
})
test('attention goes to the work', () => {
  const p = new Player(arch)
  expect(p.seek(120).focus[1]).toBeGreaterThan(10)
  expect(p.seek(225).focus[2]).toBeLessThan(-5)
})
test('done only at the end', () => {
  const p = new Player(arch)
  expect(p.seek(299).done).toBe(false); expect(p.seek(300).done).toBe(true)
})
