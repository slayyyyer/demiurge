import { schema } from './scenes.ts'

/** `room` is the most tokens one answer may use, reasoning included. */
export type Mind = {
  id: string; model: string; url: string; keyName: string; room: number; tokensPerMinute: number; tokensPerDay: number; requestsPerDay: number
}
/** A failure's `retryAfter` is the seconds to wait before one more try, or null when trying again won't help. */
export type Answer = { ok: true; json: unknown; tokens: number } | { ok: false; reason: string; retryAfter: number | null; tokens: number }

/** The most one thought can cost, prompt and answer together. */
export const mostTokens = (mind: Mind) => mind.room + 3000

const google = { url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', keyName: 'GOOGLE_KEY' }
const openrouter = { url: 'https://openrouter.ai/api/v1/chat/completions', keyName: 'OPENROUTER_KEY' }
// Google's free limit is 20 requests a day, and its "too busy" replies count. The token limits are cautious guesses.
const googleLimits = { room: 4500, tokensPerMinute: 8000, tokensPerDay: 200_000, requestsPerDay: 20 }
// OpenRouter's free models allow 50 requests a day between them, and it publishes no token limit.
const openrouterLimits = { room: 12_000, tokensPerMinute: Infinity, tokensPerDay: Infinity, requestsPerDay: 25 }

export const minds: Mind[] = [
  { id: 'gemini', model: 'gemini-4-hydrogen', ...google, ...googleLimits },
  { id: 'glm', model: 'z-ai/glm-5.3:free', ...openrouter, ...openrouterLimits },
  { id: 'nemotron', model: 'nvidia/nemotron-3.5-super-vl:free', ...openrouter, ...openrouterLimits },
]

function parsed(text: string): unknown {
  try { return JSON.parse(text) } catch { return undefined }
}

/** Asks one model for one passage. Never throws, and never repeats the key in what it returns. */
export async function ask(mind: Mind, system: string, scene: string, fetcher: typeof fetch = fetch): Promise<Answer> {
  const key = process.env[mind.keyName] ?? ''
  const failed = (reason: string, retryAfter: number | null, tokens = 0): Answer =>
    ({ ok: false, reason: key ? reason.replaceAll(key, '[key]') : reason, retryAfter, tokens })
  try {
    const reply = await fetcher(mind.url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify({
        model: mind.model,
        messages: [{ role: 'system', content: system }, { role: 'user', content: scene }],
        max_tokens: mind.room,
        reasoning_effort: 'low', // reasoning is paid for out of the same room as the answer
        response_format: { type: 'json_schema', json_schema: { name: 'passage', strict: false, schema } },
      }),
      signal: AbortSignal.timeout(300_000),
    })
    const text = await reply.text(), body = parsed(text) as any
    const choice = body?.choices?.[0]
    // OpenRouter can answer 200 and put the model host's own error in the body.
    const error = (Array.isArray(body) ? body[0] : body)?.error ?? choice?.error
    if (!reply.ok || error) {
      const status = reply.ok ? Number(error?.code) || 500 : reply.status
      const detail = error?.metadata?.raw ? ` (${typeof error.metadata.raw === 'string' ? error.metadata.raw : JSON.stringify(error.metadata.raw)})` : ''
      const reason = `${status}: ${`${error?.message ?? text}${detail}`.slice(0, 300)}`
      if (status === 429) return failed(reason, Number(reply.headers.get('retry-after')) || 60)
      return failed(reason, status >= 500 ? 10 : null)
    }
    const tokens = Number(body?.usage?.total_tokens) || mostTokens(mind)
    if (choice?.finish_reason === 'length') return failed('ran out of room', null, tokens)
    const json = parsed(String(choice?.message?.content ?? ''))
    return json === undefined ? failed('broken JSON', 0, tokens) : { ok: true, json, tokens }
  } catch (error) {
    return failed(`no reply: ${error instanceof Error ? error.message : error}`, 10)
  }
}
