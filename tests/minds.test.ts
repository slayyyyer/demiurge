import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { ask, minds } from '../rehearsal/minds.ts'
import { character, schemaText, scenes } from '../rehearsal/scenes.ts'

beforeEach(() => { vi.stubEnv('GEMINI_API_KEY', 'test-secret'); vi.stubEnv('GROQ_API_KEY', 'test-secret') })
afterEach(() => vi.unstubAllEnvs())

const reply = (body: unknown, status = 200, headers = {}) =>
  vi.fn<typeof fetch>(async () => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers }))
const thought = (content: string, finish_reason = 'stop') =>
  reply({ choices: [{ message: { content }, finish_reason }], usage: { total_tokens: 4321 } })

test('the prompt fits its share', () => {
  // four characters is roughly one token; leave a margin
  expect(scenes).toHaveLength(6)
  for (const scene of scenes) expect((character + schemaText + scene.text).length / 4).toBeLessThan(2700)
})

test('a good answer comes back as data with its cost', async () => {
  expect(await ask(minds[0], 'who', 'what', thought('{"intent":"x","steps":[]}'))).toEqual({ ok: true, json: { intent: 'x', steps: [] }, tokens: 4321 })
})

test('it asks the named model, with room for 4,500 tokens', async () => {
  for (const mind of minds) {
    const fetcher = thought('{}')
    await ask(mind, 'who', 'what', fetcher)
    const [url, options] = fetcher.mock.calls[0], body = JSON.parse(options!.body as string)
    expect(url).toBe(mind.url)
    expect(body).toMatchObject({ model: mind.model, max_completion_tokens: 4500, response_format: { type: 'json_schema' },
      messages: [{ role: 'system', content: 'who' }, { role: 'user', content: 'what' }] })
    expect(options!.body).not.toContain('test-secret')
    expect(new Headers(options!.headers).get('authorization')).toBe('Bearer test-secret')
  }
})

test('a busy reply is reported with its wait', async () => {
  expect(await ask(minds[1], 'a', 'b', reply({ error: { message: 'slow down' } }, 429, { 'retry-after': '12' })))
    .toMatchObject({ ok: false, retryAfter: 12, tokens: 0 })
})

test('running out of room is named, and not worth repeating', async () => {
  expect(await ask(minds[1], 'a', 'b', thought('{"intent":"x","st', 'length')))
    .toEqual({ ok: false, reason: 'ran out of room', retryAfter: null, tokens: 4321 })
})

test('broken JSON is worth asking again at once', async () => {
  expect(await ask(minds[1], 'a', 'b', thought('Here is my passage!'))).toMatchObject({ ok: false, reason: 'broken JSON', retryAfter: 0, tokens: 4321 })
  // Groq checks the answer itself, and reports a bad one as an error without saying what it cost.
  expect(await ask(minds[1], 'a', 'b', reply({ error: { message: 'Failed to validate JSON', code: 'json_validate_failed' } }, 400)))
    .toMatchObject({ ok: false, reason: 'broken JSON', retryAfter: 0, tokens: 7500 })
})

test('a refused key is explained without repeating it', async () => {
  const answer = await ask(minds[1], 'a', 'b', reply({ error: { message: 'Invalid API Key: test-secret' } }, 401))
  expect(answer).toMatchObject({ ok: false, retryAfter: null, reason: expect.stringContaining('Invalid API Key') })
  expect(JSON.stringify(answer)).not.toContain('test-secret')
})

test("Google's list-shaped errors and plain-text errors are both readable", async () => {
  expect(await ask(minds[0], 'a', 'b', reply([{ error: { message: 'model not found' } }], 404))).toMatchObject({ reason: expect.stringContaining('model not found') })
  expect(await ask(minds[0], 'a', 'b', reply('<html>bad gateway</html>', 502))).toMatchObject({ ok: false, retryAfter: 10 })
})

test('a lost connection is reported, not thrown', async () => {
  expect(await ask(minds[0], 'a', 'b', async () => { throw new TypeError('fetch failed') })).toMatchObject({ ok: false, retryAfter: 10 })
})
