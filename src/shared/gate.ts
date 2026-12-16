import { cellsIn } from './field.ts'
import { StepSchema, type Form, type Passage, type Step } from './passage.ts'
import { copiesOf, shapeBounds, shapeCost } from './shapes.ts'

export type Refusal = { index: number; reason: string }

export const MOST_STEPS = 12
export const LONGEST = 600
const MOST_WORDS = 80
/** Cells one step may work through at a time: about twice the whole world. Beyond this, the world visibly stalls. */
const MOST_CELLS = 12_000_000
const COLOR = /^#[0-9a-f]{6}$/i

const outside = (name: string, value: number, lo: number, hi: number) =>
  value >= lo && value <= hi ? null : `${name} must be ${lo} to ${hi}, not ${value}`
const color = (name: string, value: string) => (COLOR.test(value) ? null : `${name} must be written as #rrggbb, not ${value}`)
const timing = (start: number, duration: number) =>
  duration < 5 ? `duration must be at least 5 seconds, not ${duration}`
    : start < 0 || start + duration > LONGEST ? `it must start and finish within ${LONGEST} seconds` : null

function formProblem(form: Form): string | null {
  for (const name of ['radius', 'width', 'height', 'depth', 'thickness'] as const) {
    if (!(name in form)) continue
    const wrong = outside(name, (form as unknown as Record<string, number>)[name], 1, name === 'thickness' ? 10 : 40)
    if (wrong) return wrong
  }
  return form.kind === 'path' ? outside('points', form.points.length, 2, 12) : null
}

/** Why a well-formed step can't happen, or null when it can. */
function problem(step: Step, invented: Set<string>): string | null {
  switch (step.verb) {
    case 'speak':
      return (step.words.trim() && step.words.length <= MOST_WORDS ? null : `words must be 1 to ${MOST_WORDS} characters`) ??
        outside('start', step.start, 0, LONGEST)
    case 'substance':
      return (step.name.trim() ? null : 'a substance needs a name') ??
        (invented.has(step.name) ? `${step.name} already exists` : null) ??
        color('color', step.color) ?? outside('shine', step.shine, 0, 1) ?? outside('glow', step.glow, 0, 1)
    case 'sky':
      return outside('sunHeight', step.sunHeight, -20, 90) ?? color('sunColor', step.sunColor) ?? color('skyColor', step.skyColor) ??
        outside('fog', step.fog, 0, 1) ?? timing(step.start, step.duration)
    case 'shape': {
      const count = step.repeat?.count ?? 2
      const wrong = formProblem(step.form) ?? outside('softness', step.softness, 0, 6) ?? outside('roughness', step.roughness, 0, 1) ??
        outside('count', count, 2, 24) ?? (Number.isInteger(count) ? null : `count must be a whole number, not ${count}`) ??
        timing(step.start, step.duration) ?? (invented.has(step.substance) ? null : `${step.substance} has not been invented yet`)
      if (wrong) return wrong
      if (!copiesOf(step).some(copy => cellsIn(shapeBounds(copy)))) return 'it is outside the world'
      return shapeCost(step) <= MOST_CELLS ? null : 'it moves too much clay at once: use fewer or smaller copies'
    }
  }
}

/** Keeps the instructions that can happen and says why the others can't. Takes anything and never throws. */
export function checkPassage(input: unknown): { passage: Passage; refused: Refusal[] } {
  const given = (typeof input === 'object' && input !== null ? input : {}) as { intent?: unknown; steps?: unknown }
  const passage: Passage = { intent: typeof given.intent === 'string' ? given.intent : '', steps: [] }
  if (!Array.isArray(given.steps)) return { passage, refused: [{ index: -1, reason: 'this is not a passage: it has no list of steps' }] }

  const refused: Refusal[] = [], invented = new Set(['clay'])
  given.steps.forEach((raw: unknown, index) => {
    if (index >= MOST_STEPS) return refused.push({ index, reason: `a passage has at most ${MOST_STEPS} steps` })
    const read = StepSchema.safeParse(raw)
    if (!read.success) {
      const { path, message } = read.error.issues[0]
      return refused.push({ index, reason: path.length ? `${path.join('.')}: ${message}` : `not an instruction: ${message}` })
    }
    const wrong = problem(read.data, invented)
    if (wrong) return refused.push({ index, reason: wrong })
    if (read.data.verb === 'substance') invented.add(read.data.name)
    passage.steps.push(read.data)
  })
  return { passage, refused }
}
