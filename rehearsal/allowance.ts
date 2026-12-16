import type { Mind } from './minds.ts'

const MINUTE = 60_000, DAY = 24 * 60 * MINUTE

/** Keeps one model inside its free limits, counting everything it has been asked since the program started. */
export class Allowance {
  private spent: { at: number; tokens: number }[] = []
  private readonly mind: Mind
  private readonly now: () => number

  constructor(mind: Mind, now: () => number = Date.now) { this.mind = mind; this.now = now }

  /** Milliseconds until a thought of this size fits, or null when today's allowance can't cover it. */
  waitFor(tokens: number): number | null {
    const now = this.now(), { tokensPerMinute, tokensPerDay, requestsPerDay } = this.mind
    this.spent = this.spent.filter(s => s.at > now - DAY)
    const total = (list: { tokens: number }[]) => list.reduce((sum, s) => sum + s.tokens, 0)
    if (tokens > tokensPerMinute || this.spent.length >= requestsPerDay || total(this.spent) + tokens > tokensPerDay) return null
    const recent = this.spent.filter(s => s.at > now - MINUTE)
    let wait = 0
    while (total(recent) + tokens > tokensPerMinute) wait = recent.shift()!.at + MINUTE - now
    return wait
  }

  record(tokens: number): void { this.spent.push({ at: this.now(), tokens }) }
}
