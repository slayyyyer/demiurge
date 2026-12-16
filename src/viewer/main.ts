import { checkPassage, type Refusal } from '../shared/gate.ts'
import type { Vec3 } from '../shared/passage.ts'
import type { Frame } from '../shared/player.ts'
import { Camera } from './camera.ts'
import { Renderer } from './renderer.ts'
import type { FromWorker, ToWorker } from './world.worker.ts'

const find = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const asked = new URLSearchParams(location.search)
const canvas = find<HTMLCanvasElement>('world'), words = find('words'), readout = find('readout'), message = find('message')
const scrub = find<HTMLInputElement>('scrub'), speedPick = find<HTMLSelectElement>('speed'), pause = find<HTMLButtonElement>('pause')

function say(text: string) {
  message.textContent = text
  message.hidden = false
  document.body.classList.add('stopped')
}

async function begin() {
  const renderer = asked.has('nogpu') ? null : await Renderer.create(canvas).catch(() => null)
  if (!renderer) return say('This world needs a browser with WebGPU. Recent Chrome, Edge, Safari or Firefox should work.')

  const path = asked.get('passage') ?? 'passages/first-arch.json'
  const reply = await fetch(path).catch(() => null)
  const found: unknown = reply?.ok ? await reply.json().catch(() => null) : null
  // A rehearsal wraps its passage with notes, including what the gate already refused.
  const recording = found && typeof found === 'object' && 'passage' in found ? (found as { passage: unknown; refused?: Refusal[] }) : null
  const { passage, refused: refusedNow } = checkPassage(recording ? recording.passage : found)
  const refused = [...(recording?.refused ?? []), ...refusedNow]
  if (!passage.steps.length) return say(`There's no passage to play at ${path}.`)

  const worker = new Worker(new URL('./world.worker.ts', import.meta.url), { type: 'module' })
  const tell = (m: ToWorker) => worker.postMessage(m)
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches
  const camera = new Camera(canvas, still)

  let clock = Number(asked.get('t') ?? 0) || 0, playing = !asked.has('t'), length = 0
  let waiting = true, shown: Frame | null = null, shownAt = -Infinity, workMs = 0
  let replied = 0, changed = 0, gap = 1
  let god: Vec3 = [3, 9, 3], making = 0, saying: string | null = null, sayingUntil = 0
  const wanted = Number(asked.get('speed')) > 0 ? String(Number(asked.get('speed'))) : '8'
  if (![...speedPick.options].some(o => o.value === wanted)) speedPick.add(new Option(`${wanted}×`, wanted))
  speedPick.value = wanted

  worker.onmessage = ({ data }: MessageEvent<FromWorker>) => {
    waiting = false
    if (data.type === 'loaded') { length = data.length; scrub.max = String(length); scrub.value = String(clock); label(); return }
    shown = data.frame; workMs = data.workMs; camera.clearance = data.eyeClearance
    const jumped = Math.abs(data.seconds - shownAt) > 3 * Number(speedPick.value), now = performance.now()
    if (data.meshes.length) {
      renderer.setChunks(data.meshes)
      gap = jumped ? 1 : Math.min(400, now - replied)
      changed = now
    }
    replied = now
    if (data.frame.words !== saying) {
      saying = data.frame.words
      // Jumping past something it said long ago shouldn't make it say it again.
      sayingUntil = 0
      if (saying && !jumped) { words.textContent = saying; sayingUntil = performance.now() + 8000 }
    }
    shownAt = data.seconds
  }
  tell({ type: 'load', passage })

  const label = () => { pause.textContent = playing ? 'Pause' : length && clock >= length ? 'Play again' : 'Play' }
  pause.onclick = () => {
    if (!playing && clock >= length) clock = 0
    playing = !playing
    label()
  }
  scrub.oninput = () => { clock = Number(scrub.value); label() }
  addEventListener('keydown', e => {
    if (e.key.toLowerCase() === 'f' && !e.ctrlKey && !e.metaKey) readout.hidden = !readout.hidden
    if (e.key === ' ' && e.target === document.body) { e.preventDefault(); pause.click() }
  })
  let quietAt = performance.now() + 6000
  addEventListener('pointermove', () => { quietAt = performance.now() + 3000 })
  readout.hidden = !asked.has('stats')
  label()

  let last = performance.now(), frames: { at: number; ms: number }[] = [], readAt = 0
  const tick = (now: number) => {
    requestAnimationFrame(tick)
    const ms = now - last, dt = Math.min(0.1, ms / 1000)
    last = now
    if (playing && length) {
      clock = Math.min(length, clock + dt * Number(speedPick.value))
      if (clock >= length) playing = false
      scrub.value = String(clock)
      label()
    }
    if (!waiting) { waiting = true; tell({ type: 'seek', seconds: clock, eye: camera.eye }) }
    if (!shown) return

    const { focus, reach } = shown, seconds = now / 1000
    camera.update(dt, focus, reach)
    making += (shown.making - making) * (1 - Math.exp(-dt * 2.5))
    const round = seconds * (still ? 0.1 : 0.35), wide = reach * 0.9 + 2.5
    const goal: Vec3 = [
      focus[0] + Math.cos(round) * wide,
      focus[1] + reach * 0.55 + 2 + Math.sin(seconds * 0.8) * 0.6,
      focus[2] + Math.sin(round) * wide,
    ]
    god = god.map((v, i) => v + (goal[i] - v) * (1 - Math.exp(-dt * 0.9))) as Vec3

    const scale = Math.min(devicePixelRatio, 1920 / innerWidth)
    renderer.draw({
      eye: camera.eye, target: camera.target, seconds: seconds % 10000, sky: shown.sky, looks: shown.looks,
      god, godBrightness: 1.1 + making * 0.9 + Math.sin(seconds * 2.1) * 0.08, focus, reach, making,
      slide: Math.min(1, (performance.now() - changed) / gap),
    }, Math.round(innerWidth * scale), Math.round(innerHeight * scale))

    words.classList.toggle('heard', saying !== null && now < sayingUntil)
    const spot = renderer.project(god)
    if (spot) {
      const keep = (v: number, size: number, pad: number) => Math.min(size - pad, Math.max(pad, v))
      const x = keep(spot[0] * innerWidth, innerWidth, 170), y = keep(spot[1] * innerHeight + 46, innerHeight, 90)
      words.style.transform = `translate(${x}px, ${y}px) translateX(-50%)`
    }
    document.body.classList.toggle('quiet', now > quietAt && playing)

    frames.push({ at: now, ms })
    if (now > readAt) {
      readAt = now + 500
      frames = frames.filter(f => f.at > now - 10_000)
      const sorted = frames.map(f => f.ms).sort((a, b) => a - b), mean = sorted.reduce((a, b) => a + b, 0) / sorted.length
      readout.textContent = [
        `${(1000 / mean).toFixed(0)} fps average, slowest 5% at ${(1000 / sorted[Math.floor(sorted.length * 0.95)]).toFixed(0)}`,
        `${canvas.width} × ${canvas.height}, clay updated in ${workMs.toFixed(0)} ms`,
        renderer.card || 'graphics card not named',
        ...refused.map(r => `refused ${r.index < 0 ? 'everything' : `step ${r.index + 1}`}: ${r.reason}`),
      ].join('\n')
    }
  }
  requestAnimationFrame(tick)
}

void begin()
