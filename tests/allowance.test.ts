import { expect, test } from 'vitest'
import { Allowance } from '../rehearsal/allowance.ts'
import type { Mind } from '../rehearsal/minds.ts'

const groqMind: Mind = {
  id: 'm', model: 'm', url: 'https://example.test', keyName: 'K', tokensPerMinute: 8000, tokensPerDay: 200_000, requestsPerDay: 100,
}
const aClock = () => { let t = 1_000_000; return Object.assign(() => t, { advance: (ms: number) => { t += ms } }) }

test('a second thought waits for the minute to pass', () => {
  const clock = aClock(), a = new Allowance(groqMind, clock)
  expect(a.waitFor(7500)).toBe(0)
  a.record(7500)
  expect(a.waitFor(7500)).toBe(60_000)
  clock.advance(60_000)
  expect(a.waitFor(7500)).toBe(0)
})

test('it waits only until enough of the minute is free', () => {
  const clock = aClock(), a = new Allowance(groqMind, clock)
  a.record(5000); clock.advance(20_000); a.record(2000)
  expect(a.waitFor(6000)).toBe(40_000)
  expect(a.waitFor(1000)).toBe(0)
})

test('the free daily limit is never crossed', () => {
  const clock = aClock(), a = new Allowance(groqMind, clock)
  for (let i = 0; i < 26; i++) { a.record(7500); clock.advance(60_000) } // 195,000 of 200,000
  expect(a.waitFor(7500)).toBeNull()
  clock.advance(24 * 3_600_000)
  expect(a.waitFor(7500)).toBe(0)
})

test('the number of requests in a day counts too', () => {
  const clock = aClock(), a = new Allowance(groqMind, clock)
  for (let i = 0; i < 100; i++) { a.record(10); clock.advance(60_000) }
  expect(a.waitFor(10)).toBeNull()
})

test('a thought bigger than a whole minute can never be sent', () => {
  expect(new Allowance(groqMind, aClock()).waitFor(8001)).toBeNull()
})
