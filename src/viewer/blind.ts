import type { Recording } from '../../rehearsal/run.ts'

export const sceneIds = ['genesis', 'fallen-arch', 'obsession', 'anger', 'tenderness', 'should-not-stand']
/** Marks from 1 to 5, kept under `scene--mind`. */
export type Marks = Record<string, number>
export type Tally = { mind: string; mark: number; answers: number; seconds: number; refused: number }

function scramble(text: string): number {
  let h = 2166136261
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  h = Math.imul(h ^ (h >>> 15), 2246822507)
  return (h ^ (h >>> 13)) >>> 0
}

/**
 * Which model hides behind A, B and C in a scene: always the same for that scene, different between scenes.
 * Over all the scenes each model takes each letter equally often (when the scenes share out evenly), in an irregular order.
 */
export function blindOrder(scene: string, mindIds: string[]): string[] {
  const sorted = [...mindIds].sort(), key = sorted.join('/'), n = sorted.length || 1
  // Turn k puts each model k letters along. Deal the turns out evenly, then shuffle which scene gets which.
  const turns = sceneIds.map((_, i) => i % n)
  for (let i = turns.length - 1; i > 0; i--) {
    const j = scramble(`${key}#${i}`) % (i + 1);
    [turns[i], turns[j]] = [turns[j], turns[i]]
  }
  const turn = turns[sceneIds.indexOf(scene)] ?? scramble(scene) % n
  return sorted.map((_, letter) => sorted[(letter + turn) % n])
}

/** How each model did over the recordings that were marked, best first. `refused` is a share of everything it asked for. */
export function tally(recordings: Recording[], marks: Marks): Tally[] {
  return [...new Set(recordings.map(r => r.mind))].map(mind => {
    const own = recordings.filter(r => r.mind === mind), given = own.map(r => marks[`${r.scene}--${mind}`]).filter(m => m > 0)
    const sum = (list: number[]) => list.reduce((a, b) => a + b, 0)
    const refused = sum(own.map(r => r.refused.length)), kept = sum(own.map(r => r.passage.steps.length))
    return {
      mind, mark: given.length ? sum(given) / given.length : 0, answers: own.filter(r => r.passage.steps.length).length,
      seconds: sum(own.map(r => r.seconds)) / own.length, refused: refused / (refused + kept || 1),
    }
  }).sort((a, b) => b.mark - a.mark)
}
