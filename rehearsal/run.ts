import { existsSync, mkdirSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { checkPassage, type Refusal } from '../src/shared/gate.ts'
import type { Passage } from '../src/shared/passage.ts'
import { Allowance } from './allowance.ts'
import { ask, minds, mostTokens, type Answer, type Mind } from './minds.ts'
import { character, scenes } from './scenes.ts'

export type Recording = { scene: string; mind: string; passage: Passage; refused: Refusal[]; seconds: number; tokens: number }
export type Report = { made: Recording[]; skipped: string[]; failures: { scene: string; mind: string; reason: string }[]; notes: string[] }
type Options = { ask: typeof ask; minds: Mind[]; outDir: string; sleep: (ms: number) => Promise<void>; say?: (line: string) => void }

/** Longest wait a provider can ask for before we give up on that model for now. */
const PATIENCE = 300

const nameOf = (scene: string, mind: string) => `${scene}--${mind}.json`

function save(path: string, value: unknown): void {
  // Written aside first, so stopping halfway never leaves half a recording that a rerun would skip.
  writeFileSync(`${path}.part`, JSON.stringify(value, null, 1))
  renameSync(`${path}.part`, path)
}

export async function rehearse({ ask, minds, outDir, sleep, say = () => {} }: Options): Promise<Report> {
  const report: Report = { made: [], skipped: [], failures: [], notes: [] }
  mkdirSync(outDir, { recursive: true })

  const consult = async (mind: Mind) => {
    const missing = scenes.filter(s => !existsSync(join(outDir, nameOf(s.id, mind.id))))
    report.skipped.push(...scenes.filter(s => !missing.includes(s)).map(s => nameOf(s.id, mind.id)))
    if (!process.env[mind.keyName]) {
      if (missing.length) report.notes.push(`Skipped ${mind.id}: ${mind.keyName} isn't set.`)
      return
    }
    const allowance = new Allowance(mind)
    let finished: string | null = null

    /** One attempt, after waiting for room. JSON that isn't a passage counts as broken. */
    const attempt = async (text: string): Promise<Answer & { seconds: number }> => {
      const wait = allowance.waitFor(mostTokens(mind))
      if (wait === null) { finished = "today's free allowance is used up"; return { ok: false, reason: finished, retryAfter: null, tokens: 0, seconds: 0 } }
      if (wait) await sleep(wait + 250)
      const began = performance.now(), answer = await ask(mind, character, text)
      allowance.record(answer.tokens)
      const seconds = Math.round((performance.now() - began) / 100) / 10
      if (answer.ok && checkPassage(answer.json).refused[0]?.index === -1)
        return { ok: false, reason: 'broken JSON', retryAfter: 0, tokens: answer.tokens, seconds }
      return { ...answer, seconds }
    }

    for (const scene of missing) {
      let answer: (Answer & { seconds: number }) | null = finished ? null : await attempt(scene.text)
      if (answer && !answer.ok && answer.retryAfter !== null) {
        if (answer.retryAfter > PATIENCE) finished = answer.reason
        else {
          say(`${mind.id}, ${scene.id}: ${answer.reason}. Trying once more.`)
          if (answer.retryAfter) await sleep(answer.retryAfter * 1000 + 250)
          answer = await attempt(scene.text)
        }
      }
      if (!answer?.ok) {
        const reason = answer?.ok === false ? answer.reason : finished!
        report.failures.push({ scene: scene.id, mind: mind.id, reason })
        say(`${mind.id}, ${scene.id}: no passage. ${reason}`)
        continue
      }
      const made: Recording = { scene: scene.id, mind: mind.id, ...checkPassage(answer.json), seconds: answer.seconds, tokens: answer.tokens }
      save(join(outDir, nameOf(scene.id, mind.id)), made)
      report.made.push(made)
      say(`${mind.id}, ${scene.id}: ${made.passage.steps.length} steps kept, ${made.refused.length} refused, ${made.seconds} s`)
    }
  }
  // Each model has its own allowance, so they can think side by side.
  await Promise.all(minds.map(consult))
  save(join(outDir, 'index.json'), readdirSync(outDir).filter(f => f.endsWith('.json') && f !== 'index.json').sort())
  return report
}

if (import.meta.main) {
  console.log('Each model thinks about once a minute, so this takes around 6 to 10 minutes. Stopping is safe: a rerun fills the gaps.\n')
  const report = await rehearse({
    ask, minds, outDir: join(import.meta.dirname, '../public/rehearsals'), say: console.log,
    sleep: ms => new Promise(done => setTimeout(done, ms)),
  })
  console.log()
  console.table(Object.fromEntries(minds.map(({ id }) => {
    const made = report.made.filter(r => r.mind === id), sum = (of: (r: Recording) => number) => made.reduce((t, r) => t + of(r), 0)
    const refused = sum(r => r.refused.length), steps = sum(r => r.passage.steps.length) + refused
    return [id, {
      made: made.length, 'already had': report.skipped.filter(f => f.endsWith(`--${id}.json`)).length,
      failed: report.failures.filter(f => f.mind === id).length,
      'seconds each': made.length ? Math.round(sum(r => r.seconds) / made.length) : '-',
      'tokens each': made.length ? Math.round(sum(r => r.tokens) / made.length) : '-', 'steps refused': `${refused} of ${steps}`,
    }]
  })))
  for (const note of report.notes) console.log(note)
  if (report.notes.length) console.log('Copy .env.example to .env and put the free keys in it. Never paste them anywhere else.')
  if (report.made.length || report.skipped.length) console.log('To watch and mark them without names: npm run dev, then http://localhost:4747/gallery.html')
}
