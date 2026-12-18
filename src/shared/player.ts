import { CHUNK_COUNT, Field, makeBareIsland, type Box } from './field.ts'
import type { Passage, ShapeStep, SkyStep, SpeakStep, SubstanceStep, Vec3 } from './passage.ts'
import { applyShape, copiesOf, copyGrowth, shapeBounds } from './shapes.ts'

export type Sky = Omit<SkyStep, 'verb' | 'start' | 'duration'>
export type Substance = Omit<SubstanceStep, 'verb'>
/** How one act's clay looks right now: what it's made of, and how hot it still is from being made. */
export type Look = { substance: Substance; heat: number }
export type Frame = {
  chunks: number[]; sky: Sky; looks: Look[]; words: string | null
  focus: Vec3; reach: number; wide: number; top: number; making: number; done: boolean
}

const CLAY: Substance = { name: 'clay', color: '#8a7763', shine: 0.15, glow: 0 }
const FIRST_SKY: Sky = { sunHeight: 8, sunDirection: 215, sunColor: '#ffcfa0', skyColor: '#7d8ea3', fog: 0.7 }
/** Passage seconds for finished clay to stop glowing. */
const COOLING = 18

const ease = (t: number) => { const c = Math.min(1, Math.max(0, t)); return c * c * (3 - 2 * c) }
const mix = (a: number, b: number, t: number) => a + (b - a) * t
function mixColor(a: string, b: string, t: number): string {
  const part = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16)
  return '#' + [0, 1, 2].map(i => Math.round(mix(part(a, i), part(b, i), t)).toString(16).padStart(2, '0')).join('')
}

let island: Field | null = null
const freshIsland = () => (island ??= makeBareIsland()).clone()

/** Turns a passage and a moment in it into clay, sky, words and a place to look. */
export class Player {
  field = freshIsland()
  readonly substances: Substance[]
  readonly length: number
  /** The clay with every finished act in it, and nothing half done. */
  private baseline = freshIsland()
  private settled = 0
  private touched: Box[] = []
  private now = -1
  private readonly shapes: ShapeStep[]
  private readonly looks: Substance[]
  private readonly skies: SkyStep[]
  private readonly speeches: SpeakStep[]

  constructor(passage: Passage) {
    const byStart = <T extends { start: number }>(steps: T[]) => [...steps].sort((a, b) => a.start - b.start)
    this.substances = [CLAY, ...passage.steps.filter(s => s.verb === 'substance').map(({ verb: _, ...rest }) => rest)]
    this.shapes = byStart(passage.steps.filter(s => s.verb === 'shape'))
    this.looks = [CLAY, ...this.shapes.map(s => this.substances.findLast(m => m.name === s.substance) ?? CLAY)]
    this.skies = byStart(passage.steps.filter(s => s.verb === 'sky'))
    this.speeches = byStart(passage.steps.filter(s => s.verb === 'speak'))
    this.length = Math.max(0, ...passage.steps.map(s => ('start' in s ? s.start : 0) + ('duration' in s ? s.duration : 0)))
  }

  seek(seconds: number): Frame {
    const chunks = new Set<number>()
    if (this.now < 0 || seconds < this.now) {
      if (this.now >= 0) { this.field = freshIsland(); this.baseline = freshIsland() }
      this.settled = 0; this.touched = []
      for (let c = 0; c < CHUNK_COUNT; c++) chunks.add(c)
    }
    const moved = seconds !== this.now
    this.now = seconds
    if (moved) this.shape(seconds, chunks)
    return { chunks: [...chunks], sky: this.skyAt(seconds), ...this.attentionAt(seconds), looks: this.looksAt(seconds),
      words: this.speeches.findLast(s => s.start <= seconds)?.words ?? null, done: seconds >= this.length }
  }

  private shape(seconds: number, chunks: Set<number>): void {
    const change = (box: Box) => { for (const c of this.field.chunksTouching(box)) chunks.add(c) }
    // Take back whatever was half done, so each moment is built fresh and blends never pile up.
    for (const box of this.touched) { this.field.copyFrom(this.baseline, box); change(box) }
    this.touched = []
    // Finished acts become permanent, but only in order, because later ones blend with earlier ones.
    while (this.settled < this.shapes.length && this.shapes[this.settled].start + this.shapes[this.settled].duration <= seconds) {
      const box = applyShape(this.baseline, this.shapes[this.settled], this.settled + 1, 1)
      this.field.copyFrom(this.baseline, box); change(box)
      this.settled++
    }
    for (let i = this.settled; i < this.shapes.length; i++) {
      const step = this.shapes[i]
      if (step.start >= seconds) continue
      const box = applyShape(this.field, step, i + 1, this.growthOf(step, seconds))
      this.touched.push(box); change(box)
    }
  }

  private growthOf(step: ShapeStep, seconds: number): number {
    const t = (seconds - step.start) / (step.duration || 1)
    return step.repeat ? Math.min(1, Math.max(0, t)) : ease(t)
  }

  private skyAt(seconds: number): Sky {
    let sky = FIRST_SKY
    for (const s of this.skies) {
      if (s.start > seconds) break
      const t = ease((seconds - s.start) / (s.duration || 1))
      const turn = ((s.sunDirection - sky.sunDirection + 540) % 360) - 180
      sky = { sunHeight: mix(sky.sunHeight, s.sunHeight, t), sunDirection: sky.sunDirection + turn * t, fog: mix(sky.fog, s.fog, t),
        sunColor: mixColor(sky.sunColor, s.sunColor, t), skyColor: mixColor(sky.skyColor, s.skyColor, t) }
    }
    return sky
  }

  private looksAt(seconds: number): Look[] {
    return this.looks.map((substance, i) => {
      const step = this.shapes[i - 1]
      if (!step || step.start > seconds) return { substance, heat: 0 }
      const since = seconds - step.start - step.duration
      return { substance, heat: since <= 0 ? ease((seconds - step.start) / 4) : Math.exp((-since / COOLING) * 3) }
    })
  }

  /**
   * Where the latest act is happening and whether it's still going. reach is half its largest size,
   * wide is half its size across the ground, and top is the height of its highest point.
   */
  private attentionAt(seconds: number): { focus: Vec3; reach: number; wide: number; top: number; making: number } {
    const step = this.shapes.findLast(s => s.start <= seconds)
    if (!step) return { focus: [0, 4, 0], reach: 20, wide: 20, top: 4, making: 0 }
    const growth = this.growthOf(step, seconds), copies = copiesOf(step)
    const newest = copies.findLast((_, i) => !step.repeat || copyGrowth(i, copies.length, growth) > 0) ?? copies[0]
    const { min, max } = shapeBounds(newest)
    return {
      focus: min.map((v, a) => (v + max[a]) / 2) as Vec3,
      reach: Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2]) / 2,
      wide: Math.max(max[0] - min[0], max[2] - min[2]) / 2,
      top: max[1],
      making: seconds < step.start + step.duration ? 1 : 0,
    }
  }
}
