import { expect, test } from 'vitest'
import { Body, TRAIL, type Attention } from '../src/viewer/body.ts'
import { PassageSchema } from '../src/shared/passage.ts'
import { Player } from '../src/shared/player.ts'
import { ball } from './helpers.ts'

// A column 3 wide and 14 tall, standing on the ground at [10, 2, -4].
const work: Attention = { focus: [10, 9, -4], reach: 7, wide: 1.5, top: 16, making: 1, speaking: false }
/** Runs the body for some seconds at 60 frames a second, from a moment of real time. */
function live(body: Body, attention: Attention, seconds: number, from = 0): number {
  let now = from
  for (let i = 0; i < seconds * 60; i++) body.update(1 / 60, (now += 1 / 60), attention)
  return now
}
const across = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[2] - b[2])

test('the player says how high and how wide the work reaches', () => {
  const p = new Player(PassageSchema.parse({ intent: '', steps: [ball({ at: [0, 10, 0], form: { kind: 'ball', radius: 4 }, duration: 10 })] }))
  const frame = p.seek(10)
  expect(frame.top).toBeCloseTo(14, 0)
  expect(frame.wide).toBeCloseTo(4, 0)
})

test('while making, it works from close beside the upper part, where the camera can see it', () => {
  const body = new Body()
  live(body, work, 20)
  for (let i = 0; i < 30; i++) {
    live(body, work, 0.5, 20 + i * 0.5)
    expect(across(body.at, work.focus)).toBeGreaterThan(work.wide)
    expect(across(body.at, work.focus)).toBeLessThanOrEqual(work.wide + 3.5)
    expect(body.at[1]).toBeGreaterThan(work.focus[1])
    // The camera frames the work's middle, so it stays within reach of that rather than far above a tall top.
    expect(body.at[1]).toBeLessThanOrEqual(Math.min(work.top + 2, work.focus[1] + work.reach * 0.5 + 2.5))
  }
})

test('a wide, low mound keeps it low, not hovering at the height of its width', () => {
  const body = new Body(), mound: Attention = { focus: [0, 3, 0], reach: 15, wide: 15, top: 4, making: 1, speaking: false }
  live(body, mound, 30)
  expect(body.at[1]).toBeLessThan(mound.top + 5)
})

test('after making, it settles beside the work, lower and dimmer', () => {
  const body = new Body()
  let now = live(body, work, 20)
  const busy = body.brightness
  now = live(body, { ...work, making: 0 }, 4, now)
  const soon = [...body.at]
  live(body, { ...work, making: 0 }, 60, now)
  expect(body.at[1]).toBeLessThan(soon[1])
  expect(body.at[1]).toBeGreaterThanOrEqual(3)
  expect(across(body.at, work.focus)).toBeGreaterThan(work.wide + 1)
  expect(body.brightness).toBeLessThan(busy * 0.7)
})

test('when it speaks it brightens and nearly stops', () => {
  const quiet = new Body(), speaking = new Body(), idle = { ...work, making: 0 }
  let now = live(quiet, idle, 30); live(speaking, idle, 30)
  live(quiet, idle, 1, now); now = live(speaking, { ...idle, speaking: true }, 1, now)
  const a = [...quiet.at], b = [...speaking.at]
  live(quiet, idle, 2, now); live(speaking, { ...idle, speaking: true }, 2, now)
  expect(speaking.brightness).toBeGreaterThan(quiet.brightness + 0.4)
  expect(Math.hypot(...speaking.at.map((v, i) => v - b[i]))).toBeLessThan(Math.hypot(...quiet.at.map((v, i) => v - a[i])) * 0.5)
})

test('it leaves a trail of where it has just been, newest first', () => {
  const body = new Body()
  live(body, work, 5)
  expect(body.trail).toHaveLength(TRAIL)
  expect(body.trail[0]).toEqual(body.at)
  const ages = body.trail.map(p => Math.hypot(...p.map((v, i) => v - body.at[i])))
  expect(ages.at(-1)).toBeGreaterThan(ages[1])
})

test('a jump in the passage moves it at once, without dragging a trail across the world', () => {
  const body = new Body()
  live(body, work, 10)
  body.jump({ ...work, focus: [-40, 6, 30] })
  expect(across(body.at, [-40, 6, 30])).toBeLessThanOrEqual(work.wide + 3.5)
  for (const p of body.trail) expect(p).toEqual(body.at)
})
