import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ask, type Answer, type Mind } from '../rehearsal/minds.ts'
import { rehearse } from '../rehearsal/run.ts'
import { ball } from './helpers.ts'

// Made-up models on two providers, so these tests don't depend on which real models are in the lineup.
const mind = (id: string, keyName: string): Mind =>
  ({ id, model: id, url: 'https://example.test', keyName, room: 4500, tokensPerMinute: 8000, tokensPerDay: 200_000, requestsPerDay: 100 })
const minds = [mind('one', 'FIRST_KEY'), mind('two', 'SECOND_KEY'), mind('three', 'SECOND_KEY')]

let outDir: string
beforeEach(() => {
  outDir = mkdtempSync(join(tmpdir(), 'demiurge-'))
  vi.stubEnv('FIRST_KEY', 'test-secret'); vi.stubEnv('SECOND_KEY', 'test-secret')
})
afterEach(() => { rmSync(outDir, { recursive: true }); vi.unstubAllEnvs() })

const good: Answer = { ok: true, json: { intent: 'x', steps: [ball(), ball({ at: [500, 0, 0] })] }, tokens: 100 }
const sleep = vi.fn(async (_: number) => {})
const recordings = () => readdirSync(outDir).filter(f => f !== 'index.json')
const listed = () => JSON.parse(readFileSync(join(outDir, 'index.json'), 'utf8')) as string[]
const failing = (answer: Answer, times = Infinity) => {
  let left = times
  return vi.fn<typeof ask>(async (mind, _, scene) => mind.id === minds[1].id && scene.includes('Made a ring') && left-- > 0 ? answer : good)
}
const lost: Answer = { ok: false, reason: 'ran out of room', retryAfter: null, tokens: 100 }

test('each recording holds the checked passage and its notes', async () => {
  const report = await rehearse({ ask: async () => good, minds, outDir, sleep })
  expect(report.failures).toEqual([])
  expect(recordings()).toHaveLength(18)
  expect(listed().sort()).toEqual(recordings().sort())
  expect(JSON.parse(readFileSync(join(outDir, `genesis--${minds[0].id}.json`), 'utf8'))).toEqual({
    scene: 'genesis', mind: minds[0].id, passage: { intent: 'x', steps: [ball()] },
    refused: [{ index: 1, reason: 'it is outside the world' }], seconds: expect.any(Number), tokens: 100,
  })
})

test('one failure leaves the others in place, and a rerun asks only for what is missing', async () => {
  const report = await rehearse({ ask: failing(lost), minds, outDir, sleep })
  expect(recordings()).toHaveLength(17)
  expect(report.failures).toEqual([{ scene: 'obsession', mind: minds[1].id, reason: 'ran out of room' }])
  const again = vi.fn<typeof ask>(async () => good)
  await rehearse({ ask: again, minds, outDir, sleep })
  expect(again).toHaveBeenCalledTimes(1)
  expect(recordings()).toHaveLength(18)
  expect(listed()).toHaveLength(18)
})

test('a broken answer is asked for once more, and only once', async () => {
  const broken: Answer = { ok: false, reason: 'broken JSON', retryAfter: 0, tokens: 100 }
  expect((await rehearse({ ask: failing(broken, 1), minds, outDir, sleep })).failures).toEqual([])
  rmSync(join(outDir, `obsession--${minds[1].id}.json`))
  const stubborn = failing(broken)
  expect((await rehearse({ ask: stubborn, minds, outDir, sleep })).failures).toHaveLength(1)
  expect(stubborn).toHaveBeenCalledTimes(2)
})

test('an answer that is JSON but not a passage counts as broken', async () => {
  const odd = failing({ ok: true, json: { hello: 1 }, tokens: 100 }, 1)
  expect((await rehearse({ ask: odd, minds, outDir, sleep })).failures).toEqual([])
  expect(odd).toHaveBeenCalledTimes(19)
})

test('a busy reply is waited out, but a wait of hours ends that model for now', async () => {
  sleep.mockClear()
  await rehearse({ ask: failing({ ok: false, reason: 'busy', retryAfter: 12, tokens: 0 }, 1), minds, outDir, sleep })
  expect(sleep.mock.calls.some(([ms]) => ms >= 12_000 && ms < 13_000)).toBe(true)
  expect(recordings()).toHaveLength(18)
  rmSync(outDir, { recursive: true })
  const report = await rehearse({ ask: failing({ ok: false, reason: 'busy', retryAfter: 7200, tokens: 0 }), minds, outDir, sleep })
  expect(recordings()).toHaveLength(14) // obsession is the third scene, so that model has two
  expect(report.failures.filter(f => f.mind === minds[1].id)).toHaveLength(4)
})

test('a missing key skips that provider only', async () => {
  vi.stubEnv('FIRST_KEY', '')
  const report = await rehearse({ ask: async () => good, minds, outDir, sleep })
  expect(recordings()).toHaveLength(12)
  expect(report.notes.join()).toContain('FIRST_KEY')
})

test('recordings and the report never contain a key', async () => {
  const body = { choices: [{ message: { content: JSON.stringify(good.ok && good.json) }, finish_reason: 'stop' }], usage: { total_tokens: 9 } }
  const report = await rehearse({ minds, outDir, sleep, ask: (mind, system, scene) => ask(mind, system, scene, async () => mind === minds[2]
    ? new Response(JSON.stringify({ error: { message: 'bad key test-secret' } }), { status: 401 }) : new Response(JSON.stringify(body))) })
  expect(recordings()).toHaveLength(12)
  for (const f of recordings()) expect(readFileSync(join(outDir, f), 'utf8')).not.toContain('test-secret')
  expect(JSON.stringify(report)).not.toContain('test-secret')
})
