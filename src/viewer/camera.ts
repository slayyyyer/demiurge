import type { Vec3 } from '../shared/passage.ts'

const IDLE_MS = 30_000
const toward = (from: number, to: number, rate: number, dt: number) => from + (to - from) * (1 - Math.exp(-rate * dt))
const within = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** Circles whatever is being made. Hands over when you drag, scroll or press WASD, and drifts back after 30 idle seconds. */
export class Camera {
  eye: Vec3 = [0, 12, 34]
  target: Vec3 = [0, 4, 0]
  /** Set from the worker: how far the eye is from the nearest clay. */
  clearance = 8
  private yaw = 1.75
  private pitch = 0.24
  private distance = 34
  private lift = 0
  private touchedAt = -Infinity
  private readonly keys = new Set<string>()
  private readonly still: boolean

  constructor(canvas: HTMLElement, still: boolean) {
    this.still = still
    const touch = () => { this.touchedAt = performance.now() }
    canvas.addEventListener('pointerdown', e => canvas.setPointerCapture(e.pointerId))
    canvas.addEventListener('pointermove', e => {
      if (!canvas.hasPointerCapture(e.pointerId)) return
      touch()
      this.yaw -= e.movementX * 0.005
      this.pitch = within(this.pitch + e.movementY * 0.004, -0.1, 1.4)
    })
    canvas.addEventListener('wheel', e => {
      e.preventDefault(); touch()
      this.distance = within(this.distance * Math.exp(e.deltaY * 0.001), 8, 110)
    }, { passive: false })
    addEventListener('keydown', e => {
      const key = e.key.toLowerCase()
      if (['w', 'a', 's', 'd'].includes(key) && !e.ctrlKey && !e.metaKey) { this.keys.add(key); touch() }
    })
    addEventListener('keyup', e => this.keys.delete(e.key.toLowerCase()))
    addEventListener('blur', () => this.keys.clear())
  }

  update(dt: number, focus: Vec3, reach: number): void {
    if (this.keys.size) this.touchedAt = performance.now()
    if (performance.now() - this.touchedAt > IDLE_MS) this.follow(dt, focus, within(reach * 2.7, 29, 40))
    else this.wander(dt)

    // Rise off the ground when the clay gets close, and settle back once it's clear.
    const lift = this.clearance < 2.5 ? this.lift + (2.5 - this.clearance) * 2 : this.clearance > 4 ? Math.max(0, this.lift - 1) : this.lift
    this.lift = toward(this.lift, lift, 2, dt)
    const flat = Math.cos(this.pitch) * this.distance
    this.eye = [
      this.target[0] + Math.sin(this.yaw) * flat,
      Math.max(1.2, this.target[1] + Math.sin(this.pitch) * this.distance + this.lift),
      this.target[2] + Math.cos(this.yaw) * flat,
    ]
  }

  private follow(dt: number, focus: Vec3, away: number): void {
    if (this.still) {
      if (Math.hypot(...this.target.map((v, i) => v - focus[i])) > 8) { this.target = [...focus]; this.distance = away }
      return
    }
    // Lean towards the middle of the world, so what's already there stays in the picture.
    const aim: Vec3 = [focus[0] * 0.75, focus[1], focus[2] * 0.75]
    this.target = this.target.map((v, i) => toward(v, aim[i], 0.45, dt)) as Vec3
    this.distance = toward(this.distance, away, 0.35, dt)
    this.pitch = toward(this.pitch, 0.2, 0.3, dt)
    // Drift round slowly. When the work is off to one side, swing to its outer side and look back across the world.
    const aside = Math.hypot(focus[0], focus[2])
    const off = Math.atan2(focus[0], focus[2]) - this.yaw, turn = Math.atan2(Math.sin(off), Math.cos(off))
    this.yaw += dt * (aside > 10 && Math.abs(turn) > 0.5 ? within(turn * 0.2, -0.13, 0.13) : -0.022)
  }

  private wander(dt: number): void {
    const on = (key: string) => Number(this.keys.has(key))
    const ahead = on('w') - on('s'), side = on('d') - on('a')
    const s = Math.sin(this.yaw), c = Math.cos(this.yaw), step = dt * this.distance * 0.6
    this.target[0] = within(this.target[0] + (-s * ahead + c * side) * step, -60, 60)
    this.target[2] = within(this.target[2] + (-c * ahead - s * side) * step, -60, 60)
  }
}
