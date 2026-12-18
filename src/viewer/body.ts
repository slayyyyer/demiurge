import type { Vec3 } from '../shared/passage.ts'

/** What the body pays attention to: the latest work and its size (as the player gives it), whether it's being made, and whether the god is speaking. */
export type Attention = { focus: Vec3; reach: number; wide: number; top: number; making: number; speaking: boolean }

/** How many recent places the trail remembers, and how far apart in seconds. */
export const TRAIL = 24
const TRAIL_STEP = 0.08
/** Seconds of nothing being made before it has fully settled. */
const SETTLING = 20

const toward = (from: number, to: number, rate: number, dt: number) => from + (to - from) * (1 - Math.exp(-rate * dt))
const mix = (a: number, b: number, t: number) => a + (b - a) * t

/** The god's body: a light that works from close beside what it's making, then drifts out and settles by its foot, dimming. */
export class Body {
  at: Vec3 = [3, 9, 3]
  brightness = 1
  /** Where it has just been, newest first. */
  trail: Vec3[] = Array.from({ length: TRAIL }, () => [...this.at] as Vec3)
  private angle = 0
  /** How much it is working right now, easing between 0 and 1. */
  busy = 0
  private rest = 0
  private voice = 0
  private laid = 0
  private now = 0
  private readonly still: boolean

  constructor(still = false) { this.still = still }

  update(dt: number, now: number, a: Attention): void {
    this.now = now
    this.busy = toward(this.busy, a.making, 2.5, dt)
    this.voice = toward(this.voice, a.speaking ? 1 : 0, 3, dt)
    this.rest = a.making > 0.5 ? toward(this.rest, 0, 2, dt) : Math.min(1, this.rest + dt / SETTLING)
    // It circles faster while it works, and nearly stops to speak or to rest.
    this.angle += dt * (this.still ? 0.3 : 1) * mix(0.35, 0.6, this.busy) * mix(1, 0.08, this.voice) * mix(1, 0.4, this.rest)
    const goal = this.goal(a)
    this.at = this.at.map((v, i) => toward(v, goal[i], mix(0.9, 1.6, this.busy), dt)) as Vec3
    this.brightness = (1.1 + this.busy * 0.9 + this.voice * 0.9) * mix(1, 0.55, this.rest) + Math.sin(now * 2.1) * 0.08
    if (now - this.laid >= TRAIL_STEP) { this.trail.pop(); this.trail.unshift([...this.at]); this.laid = now }
    this.trail[0] = [...this.at]
  }

  /** Puts it straight at its place, for when the passage jumps rather than plays. */
  jump(a: Attention): void {
    this.busy = a.making; this.rest = 0; this.voice = 0
    this.at = this.goal(a)
    this.trail = this.trail.map(() => [...this.at] as Vec3)
  }

  private goal({ focus, reach, wide, top }: Attention): Vec3 {
    const bottom = 2 * focus[1] - top
    // The camera frames the middle of the work, so the body keeps near that rather than far above a tall top.
    const upper = focus[1] + reach * 0.5
    // Working: a close circle beside the upper part. Afterwards: further out, sinking to beside its foot.
    const radius = mix(wide + 3, wide + 2, this.busy)
    const idleHeight = mix(Math.min(top + 3, upper + 3), Math.max(3, bottom + 1.5), this.rest)
    const height = mix(idleHeight, Math.min(top + 1.5, upper + 2), this.busy) + Math.sin(this.now * 0.8) * 0.4 * (1 - this.rest * 0.7)
    return [focus[0] + Math.cos(this.angle) * radius, Math.max(3, height), focus[2] + Math.sin(this.angle) * radius]
  }
}
