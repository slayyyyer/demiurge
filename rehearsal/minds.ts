import { schema } from './scenes.ts'

export type Mind = {
  id: string; model: string; url: string; keyName: string; tokensPerMinute: number; tokensPerDay: number; requestsPerDay: number
}
/** A failure's `retryAfter` is the seconds to wait before one more try, or null when trying again won't help. */
export type Answer = { ok: true; json: unknown; tokens: number } | { ok: false; reason: string; retryAfter: number | null; tokens: number }

const ANSWER_ROOM = 4500
/** The most one thought can cost, prompt and answer together. */
export const THOUGHT = 7500

const google = { url: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions', keyName: 'GEMINI_API_KEY' }
const groq = { url: 'https://api.groq.com/openai/v1/chat/completions', keyName: 'GROQ_API_KEY' }
// Groq's published limits. Google shows its own only inside the account, so Gemini starts with the same ones.
const limits = { tokensPerMinute: 8000, tokensPerDay: 200_000, requestsPerDay: 100 }

export const minds: Mind[] = [
  { id: 'gemini', model: 'gemini-4-hydrogen', ...google, ...limits },
  { id: 'gpt-oss', model: 'openai/gpt-oss-120b', ...groq, ...limits },
  { id: 'qwen', model: 'qwen/qwen3.8-27b', ...groq, ...limits },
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
        max_completion_tokens: ANSWER_ROOM,
        reasoning_effort: 'low', // reasoning is paid for out of the same room as the answer
        response_format: { type: 'json_schema', json_schema: { name: 'passage', strict: false, schema } },
      }),
      signal: AbortSignal.timeout(180_000),
    })
    const text = await reply.text(), body = parsed(text) as any
    if (!reply.ok) {
      const error = (Array.isArray(body) ? body[0] : body)?.error
      if (error?.code === 'json_validate_failed') return failed('broken JSON', 0, THOUGHT)
      const reason = `${reply.status}: ${String(error?.message ?? text).slice(0, 300)}`
      if (reply.status === 429) return failed(reason, Number(reply.headers.get('retry-after')) || 60)
      return failed(reason, reply.status >= 500 ? 10 : null)
    }
    const choice = body?.choices?.[0], tokens = Number(body?.usage?.total_tokens) || THOUGHT
    if (choice?.finish_reason === 'length') return failed('ran out of room', null, tokens)
    const json = parsed(String(choice?.message?.content ?? ''))
    return json === undefined ? failed('broken JSON', 0, tokens) : { ok: true, json, tokens }
  } catch (error) {
    return failed(`no reply: ${error instanceof Error ? error.message : error}`, 10)
  }
}
