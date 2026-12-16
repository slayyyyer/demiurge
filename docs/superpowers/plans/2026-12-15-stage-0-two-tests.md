# Stage 0: Two Tests Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Find out, as cheaply as possible, whether rising clay looks godlike at full speed on Justin's laptop, and whether an AI given our vocabulary makes things worth looking at.

**Architecture:** A browser page holds the clay world in a background worker, which shapes it and turns it into triangles. The main thread draws those with WebGPU. A separate command asks three free AI models for passages and saves the answers as files, which the same page plays back. There's no world server yet.

**Tech Stack:** TypeScript 7, Vite 8, Vitest 5, Zod 4, raw WebGPU with `@webgpu/types`, Node 24. AI calls use plain `fetch`, with no provider library.

**Spec:** `docs/superpowers/specs/2026-12-15-demiurge-design.md`

## Global Constraints

- Everything runs locally. No cloud code or containers. The only accounts are free AI ones with no payment card.
- No game engine, 3D library or physics library. The engine is ours.
- World: 128 × 128 m, 48 m tall, half-metre cells, 32-cell chunks. Each cell is one byte of distance and one byte of material.
- x and z run from -64 to 64. y runs from -16 to 32, with sea level at 0.
- A passage has at most 12 instructions and lasts 300 to 600 seconds. Playback has a speed control so it can be judged quickly.
- Targets: 60 frames a second on the RTX 3050 Ti and 30 on Intel Iris Xe, at 1920 × 1080, **while clay is moving**.
- AI models, all on free plans: `gemini-4-hydrogen` (Google), `openai/gpt-oss-120b` and `qwen/qwen3.8-27b` (Groq). **Cost: $0.**
- A thought fits in 7,500 tokens, prompt and answer together, because Groq's free plan allows 8,000 a minute.
- AI keys come from the environment. They never appear in code, recordings or the browser.
- TypeScript uses `erasableSyntaxOnly` and `.ts` import endings, so Node can run the scripts directly.
- This is throwaway code. Tests cover only the parts with right answers. Keeping any of it for Stage 1 is a separate decision.

## Not tested here

Falling bodies, erosion, weather beyond fog, memory, the god's own pictures of the world, and beings. Those belong to later stages.

## Review Focus

1. **A shape partly or wholly outside the island:** it's clipped at the edge and nothing crashes (Task 1).
2. **A material used before it was invented:** that instruction is refused with a readable reason and the rest still play (Task 4).
3. **Zero, negative or absurd sizes from the AI:** refused, never drawn (Task 4).
4. **A browser without WebGPU:** a plain sentence, not a blank page (Task 3).
5. **A rehearsal that stops halfway** (allowance used up, refusal or lost connection): finished recordings are kept, and rerunning only does the missing ones (Task 5).

## Files

| File | Responsibility |
|---|---|
| `src/shared/passage.ts` | The vocabulary: Zod schemas and types |
| `src/shared/field.ts` | The clay grid: storage, coordinates, copying regions |
| `src/shared/shapes.ts` | Distance formulas and pressing a shape into the clay |
| `src/shared/gate.ts` | Accepts or refuses each instruction |
| `src/shared/player.ts` | Turns a passage and a time into clay changes, sky and words |
| `src/viewer/surface.ts` | Turns a chunk of clay into triangles |
| `src/viewer/world.worker.ts` | Runs the player and surface code off the main thread |
| `src/viewer/renderer.ts`, `src/viewer/shaders.wgsl` | Drawing |
| `src/viewer/camera.ts` | Follow and wander |
| `src/viewer/main.ts`, `index.html` | The page, speed control and frame counter |
| `src/viewer/gallery.ts`, `gallery.html` | Blind comparison of the three models |
| `rehearsal/character.md`, `rehearsal/scenes.ts` | What the AI is told |
| `rehearsal/minds.ts` | The three models and one way to call them |
| `rehearsal/allowance.ts`, `rehearsal/run.ts` | Staying inside the free limits, and the rehearsal command |

---

### Task 1: Clay you can shape

**Files:**
- Create: `package.json`, `tsconfig.json`, `vite.config.ts`, `.gitignore`, `src/shared/passage.ts`, `src/shared/field.ts`, `src/shared/shapes.ts`
- Test: `tests/field.test.ts`, `tests/shapes.test.ts`

**Interfaces:**
- Produces, `passage.ts` (Zod schemas with these inferred types):

```ts
type Vec3 = [number, number, number]            // a plain 3-number array on the wire
type Form =
  | { kind: 'ball'; radius: number }
  | { kind: 'block'; width: number; height: number; depth: number }
  | { kind: 'column' | 'cone' | 'mound'; radius: number; height: number }
  | { kind: 'ring'; radius: number; thickness: number }
  | { kind: 'arch'; width: number; height: number; thickness: number }
  | { kind: 'path'; points: Vec3[]; thickness: number }
type Timing = { start: number; duration: number }   // seconds from passage start
type ShapeStep = Timing & {
  verb: 'shape'; mode: 'add' | 'carve'; form: Form; at: Vec3; turn: number
  substance: string; softness: number; roughness: number
  repeat: { count: number; offset: Vec3; turn: number } | null
}
type SubstanceStep = { verb: 'substance'; name: string; color: string; shine: number; glow: number }
type SkyStep = Timing & { verb: 'sky'; sunHeight: number; sunDirection: number; sunColor: string; skyColor: string; fog: number }
type SpeakStep = { verb: 'speak'; start: number; words: string }
type Step = ShapeStep | SubstanceStep | SkyStep | SpeakStep
type Passage = { intent: string; steps: Step[] }
```

  The schema carries no number limits, because the gate (Task 4) owns them.
- Produces, `field.ts`: `type Box = { min: Vec3; max: Vec3 }` in metres; `class Field` with `distanceAt(p: Vec3): number` (metres, smoothly interpolated, negative inside), `materialAt(p: Vec3): number`, `clone(): Field`, `copyFrom(other: Field, box: Box): void`, `chunksTouching(box: Box): number[]`; and `makeBareIsland(): Field`.
- Produces, `shapes.ts`: `formDistance(form: Form, local: Vec3): number`, `shapeBounds(step: ShapeStep): Box`, `applyShape(field: Field, step: ShapeStep, material: number, growth: number): Box`.

**Decisions:**
- 256 × 96 × 256 cells, 8 × 3 × 8 = 192 chunks. Distance is stored as a signed byte covering -2 m to +2 m.
- `at` is the middle of the base for block, column, cone, mound and arch, and the center for ball and ring. Path points are offsets from `at`. `turn` is degrees around the vertical.
- The bare island is a low disc, 45 m in radius, with its top 2 m above the sea and softly sloping edges. Material 0.
- `growth` runs from 0 to 1. Standing forms rise out of the ground (moved down by `(1 - growth) × height`). Ball and ring swell from their center. Path extends along its length. Carving always deepens by scaling the form.
- Blending is a polynomial smooth minimum with a radius of `softness` metres. Roughness adds repeatable noise of up to `roughness × 1.5` metres, based on world position so it doesn't shimmer as a shape grows.

- [ ] **Step 1: Set up the project.** Scripts: `dev` (vite), `test` (vitest run), `check` (tsc --noEmit), `rehearse` (`node --env-file=.env rehearsal/run.ts`). Ignore `node_modules`, `dist`, `.env`.
- [ ] **Step 2: Write the failing tests**

```ts
const ball = (over = {}): ShapeStep => ({ verb: 'shape', mode: 'add', form: { kind: 'ball', radius: 4 },
  at: [0, 15, 0], turn: 0, substance: 'clay', softness: 0, roughness: 0, repeat: null, start: 0, duration: 10, ...over })

test('bare island is solid below and empty above', () => {
  const f = makeBareIsland()
  expect(f.distanceAt([0, 0, 0])).toBeLessThan(0)
  expect(f.distanceAt([0, 5, 0])).toBeGreaterThan(0)
  expect(f.distanceAt([60, 1, 0])).toBeGreaterThan(0)
})
test('a ball has its surface at its radius and its own material', () => {
  const f = makeBareIsland(); applyShape(f, ball(), 3, 1)
  expect(f.distanceAt([4, 15, 0])).toBeCloseTo(0, 1)
  expect(f.materialAt([0, 15, 0])).toBe(3)
})
test('carving removes clay', () => {
  const f = makeBareIsland(); applyShape(f, ball({ mode: 'carve', at: [0, 2, 0] }), 0, 1)
  expect(f.distanceAt([0, 0, 0])).toBeGreaterThan(0)
})
test('an arch has an opening and two legs', () => {
  const arch: Form = { kind: 'arch', width: 12, height: 10, thickness: 2 }
  expect(formDistance(arch, [0, 3, 0])).toBeGreaterThan(0)
  expect(formDistance(arch, [5, 3, 0])).toBeLessThan(0)
  expect(formDistance(arch, [0, 9, 0])).toBeLessThan(0)
})
test('a column rises out of the ground', () => {
  const column = ball({ form: { kind: 'column', radius: 2, height: 10 }, at: [0, 2, 0] })
  const half = makeBareIsland(); applyShape(half, column, 1, 0.5)
  expect(half.distanceAt([0, 6, 0])).toBeLessThan(0)
  expect(half.distanceAt([0, 9, 0])).toBeGreaterThan(0)
})
test('shapes over the edge are clipped, not fatal', () => {
  const f = makeBareIsland()
  expect(() => applyShape(f, ball({ at: [63, 0, 63] }), 1, 1)).not.toThrow()
  expect(() => applyShape(f, ball({ at: [900, 0, 0] }), 1, 1)).not.toThrow()
})
test('copyFrom restores a region exactly', () => {
  const clean = makeBareIsland(); const f = clean.clone()
  f.copyFrom(clean, applyShape(f, ball(), 3, 1))
  expect(f).toEqual(clean)
})
```

- [ ] **Step 3: Run `npm test`.** Expected: FAIL, modules missing.
- [ ] **Step 4: Implement the three files.** `applyShape` visits only the cells inside `shapeBounds`, widened by softness, roughness and 2 m.
- [ ] **Step 5: Run `npm test` and `npm run check`.** Expected: all pass, no type errors.
- [ ] **Step 6: Commit** `feat: clay grid that can be shaped`

---

### Task 2: Clay becomes a surface

**Files:**
- Create: `src/viewer/surface.ts`
- Test: `tests/surface.test.ts`

**Interfaces:**
- Consumes: `Field`, `makeBareIsland`, `applyShape`.
- Produces: `type Surface = { positions: Float32Array; normals: Float32Array; materials: Uint8Array; openness: Float32Array; indices: Uint32Array }` and `buildSurface(field: Field, chunk: number): Surface`.

**Decisions:**
- Use the naive surface nets method. Each chunk reads one cell beyond its border, and only emits faces for edges it owns, so neighbors meet with no gaps or doubles.
- Normals come from the slope of the distance field. Triangles wind counter-clockwise seen from outside.
- `openness` is soft shading in creases: sample the field 1, 2 and 4 m out along the normal and compare with the open-air distance. 0 is buried, 1 is fully open. This gives clay its soft look cheaply.

- [ ] **Step 1: Write the failing tests**, using a 6 m ball at `[0, 16, 0]`, which crosses several chunks. Merge all 192 chunks, welding vertices at equal positions.

```ts
test('the surface is closed across chunk borders', () => {
  // every edge of the welded ball is shared by exactly two triangles
  expect(edgeUseCounts(weldedBall).every(n => n === 2)).toBe(true)
})
test('vertices sit on the ball', () => {
  for (const p of ballVertices) expect(Math.abs(length(sub(p, [0, 16, 0])) - 6)).toBeLessThan(0.3)
})
test('normals and winding face outward', () => {
  for (const t of ballTriangles) expect(dot(faceNormal(t), sub(center(t), [0, 16, 0]))).toBeGreaterThan(0)
})
test('empty chunks give empty surfaces', () => {
  expect(buildSurface(makeBareIsland(), skyChunk).indices.length).toBe(0)
})
test('a crease is less open than a peak', () => {
  expect(opennessNear([4.5, 2, 0])).toBeLessThan(opennessNear([0, 12, 0]))  // column of radius 4 on the island
})
```

- [ ] **Step 2: Run `npm test`.** Expected: FAIL, `buildSurface` missing.
- [ ] **Step 3: Implement `buildSurface`.**
- [ ] **Step 4: Run `npm test`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat: turn clay into a closed surface`

---

### Task 3: Watch an arch rise (Test 1)

**Files:**
- Create: `src/shared/player.ts`, `src/viewer/world.worker.ts`, `src/viewer/renderer.ts`, `src/viewer/shaders.wgsl`, `src/viewer/camera.ts`, `src/viewer/main.ts`, `index.html`, `public/passages/first-arch.json`
- Test: `tests/player.test.ts`

**Interfaces:**
- Consumes: everything from Tasks 1 and 2.
- Produces: `class Player { constructor(passage: Passage); seek(seconds: number): Frame; readonly length: number }` where `type Frame = { chunks: number[]; sky: Sky; words: string | null; focus: Vec3; done: boolean }`, with `player.field: Field` and `player.substances: Substance[]`. `type Sky` is `SkyStep` without verb and timing. `type Substance` is `SubstanceStep` without verb.
- Produces: the page accepts `?passage=<path>`, `&t=<seconds>` (start there, paused) and `&speed=<n>`. The default is `passages/first-arch.json` at speed 8.

**Decisions:**
- The player keeps a **baseline** field containing finished steps. On each update it restores the changed region from the baseline, then reapplies every unfinished step, in order, at its current growth. A finished step joins the baseline only once every step before it has. This stops blending from building up frame after frame.
- Growth eases in and out. Repeats are staggered: each begins as the one before it is half grown.
- Seeking backward rebuilds from the bare island.
- `focus` is the middle of whatever is currently changing, and otherwise the last place that changed.
- A substance step takes effect at once. Words show for 8 real seconds whatever the speed.
- The worker updates clay 12 times a second and sends only changed chunks. The main thread draws every frame.
- The look, which is the whole point of this test: low warm sun with soft shadows (one 2048 shadow map), blue-grey light from the sky, `openness` darkening creases, distance fog that takes the sky's color, glowing materials, a moving sea at height 0, and gentle film-style tone mapping. The god is a small soft light hovering near `focus`.
- The camera circles `focus` slowly from 25 to 40 m away and never goes under the surface. Drag, wheel and WASD take over. After 30 idle seconds it follows again. With reduced motion turned on, it holds still and cuts between places.
- A corner readout, toggled with F, shows frames a second, the slowest 5% of frames over the last 10 seconds, and the graphics card's name if the browser gives it.

**`first-arch.json`** is written by hand and runs 300 seconds: grey dusk with fog; *"Too flat here."*; a mound rises; pale stone is invented; an arch rises on the mound; six standing stones appear in a curve; a carved pool; the sun drops and reddens; a small glowing ball swells under the arch; *"There."*

- [ ] **Step 1: Write the failing player tests**

```ts
test('seeking in small steps matches one jump', () => {
  const slow = new Player(arch); for (let t = 0; t <= 300; t += 5) slow.seek(t)
  const fast = new Player(arch); fast.seek(300)
  expect(slow.field).toEqual(fast.field)
})
test('overlapping steps that end out of order match one jump', () => { /* same check: step A runs 0-100 s, B runs 10-20 s, touching */ })
test('seeking backward undoes the work', () => {
  const p = new Player(arch); p.seek(300); p.seek(0)
  expect(p.field).toEqual(makeBareIsland())
})
test('words appear at their time', () => {
  expect(new Player(arch).seek(spokenAt).words).toBe('Too flat here.')
})
test('done only at the end', () => {
  const p = new Player(arch)
  expect(p.seek(299).done).toBe(false); expect(p.seek(300).done).toBe(true)
})
```

- [ ] **Step 2: Run `npm test`.** Expected: FAIL, `Player` missing.
- [ ] **Step 3: Implement `player.ts`.** Run `npm test`. Expected: PASS.
- [ ] **Step 4: Build the worker, renderer, camera and page.**
- [ ] **Step 5: Check the no-WebGPU path.** Load with `?nogpu=1`, which skips the graphics request. Expected: the page reads "This world needs a browser with WebGPU. Recent Chrome, Edge, Safari or Firefox should work." with no console errors.
- [ ] **Step 6: Look at it.** Run `npm run dev`, play the whole passage and take pictures at 0, 60, 120, 200 and 300 seconds. Fix cracks, popping, shimmer and flat lighting before judging it.
- [ ] **Step 7: Measure it** in Chrome at 1920 × 1080 during the arch's rise, at speed 1 and speed 8, on each graphics card. Windows Settings > System > Display > Graphics picks the card. Record the numbers in `docs/stage-0-results.md`.
- [ ] **Step 8: Commit** `feat: watch clay rise into an arch`

**Verdict 1, Justin's call:**

| Question | Pass |
|---|---|
| Does it look like creation, not a loading effect? | Justin says yes |
| RTX 3050 Ti while clay moves | 60 average, slowest 5% at 45 or better |
| Intel Iris Xe while clay moves | 30 average |

If speed fails but the look passes, move surface building onto the graphics card and measure again. If the look fails after one round of lighting work, stop and rethink the material.

---

### Task 4: The gate

**Files:**
- Create: `src/shared/gate.ts`
- Test: `tests/gate.test.ts`

**Interfaces:**
- Consumes: `Passage`, `Step`, `shapeBounds`.
- Produces: `checkPassage(input: unknown): { passage: Passage; refused: { index: number; reason: string }[] }`. It never throws.

**Decisions:** limits, all inclusive:

| What | Limit |
|---|---|
| Steps in a passage | 12; extra ones are refused |
| Radius, width, height, depth | 1 to 40 m |
| Thickness | 1 to 10 m |
| Path points | 2 to 12 |
| Repeat count | 2 to 24 |
| Softness, roughness | 0 to 6 m, 0 to 1 |
| Shine, glow, fog | 0 to 1 |
| Sun height | -20 to 90 degrees |
| Start plus duration | within 600 s; duration at least 5 s |
| Colors | `#rrggbb` |
| Words | 1 to 80 characters |
| Substances | 12 per passage; `clay` always exists |
| Position | the shape must touch the world |

A step may use only `clay` or a substance from an earlier accepted step. Input that isn't a passage at all gives an empty passage and one refusal with index -1.

- [ ] **Step 1: Write the failing tests.** One valid passage passes untouched. Then one test per case below, each checking that the bad step is refused, the reason contains the quoted text, and the other steps survive:

```ts
[ballOf(0), 'radius must be 1 to 40'], [ballOf(-3), 'radius must be 1 to 40'], [ballOf(NaN), 'radius'],
[ballOf(5000), 'radius must be 1 to 40'], [madeOf('moonstone'), 'moonstone has not been invented'],
[ballAt([500, 0, 0]), 'outside the world'], [speaking('x'.repeat(81)), '80 characters'],
[thirteenthStep, 'at most 12'], [coloured('red'), '#rrggbb'], [lasting(590, 20), '600 seconds'],
```

  Also: `checkPassage(null)`, `checkPassage('hello')` and `checkPassage({})` each return no steps and one refusal at index -1.
- [ ] **Step 2: Run `npm test`.** Expected: FAIL, `checkPassage` missing.
- [ ] **Step 3: Implement `checkPassage`.** Run `npm test`. Expected: PASS.
- [ ] **Step 4: Send every passage the page loads through the gate,** and list refusals in the corner readout.
- [ ] **Step 5: Commit** `feat: gate that refuses bad instructions with a reason`

---

### Task 5: Ask three minds

**Files:**
- Create: `rehearsal/character.md`, `rehearsal/scenes.ts`, `rehearsal/minds.ts`, `rehearsal/allowance.ts`, `rehearsal/run.ts`
- Test: `tests/allowance.test.ts`, `tests/minds.test.ts`, `tests/run.test.ts`

**Interfaces:**
- Consumes: the `Passage` schema and `checkPassage`.
- Produces, `minds.ts`: `type Mind = { id: string; model: string; url: string; keyName: string; tokensPerMinute: number; tokensPerDay: number; requestsPerDay: number }`, `minds: Mind[]`, `type Answer = { ok: true; json: unknown; tokens: number } | { ok: false; reason: string; retryAfter: number | null; tokens: number }` and `ask(mind: Mind, system: string, scene: string, fetcher?: typeof fetch): Promise<Answer>`.
- Produces, `allowance.ts`: `class Allowance { constructor(mind: Mind, now?: () => number); waitFor(tokens: number): number | null; record(tokens: number): void }`. `waitFor` returns milliseconds to wait, or `null` when the day's allowance can't cover it.
- Produces, `run.ts`: `rehearse(options: { ask: typeof ask; minds: Mind[]; outDir: string; sleep: (ms: number) => Promise<void> }): Promise<Report>`. Tests pass in a fake `ask` and `sleep`.
- Produces: `public/rehearsals/<scene>--<mind id>.json` containing `{ scene, mind, passage, refused, seconds, tokens }`, and `public/rehearsals/index.json`, a list of those filenames.

**Decisions:**
- All three are called the same way, through the OpenAI-style chat endpoint each provider offers: `https://generativelanguage.googleapis.com/v1beta/openai/chat/completions` with `GEMINI_API_KEY`, and `https://api.groq.com/openai/v1/chat/completions` with `GROQ_API_KEY`. A model on this laptop could be added later the same way.
- Groq limits: 8,000 tokens a minute, 200,000 tokens and 100 requests a day, for each model. Google shows its limits only inside the account, so start Gemini at the same numbers and raise them after reading the real ones.
- The answer is requested as JSON matching `z.toJSONSchema(PassageSchema)`, non-strict. It's then parsed, checked against the schema, and sent through the gate. If the JSON is broken, ask once more, then report a failure.
- The prompt may use at most 3,000 tokens and the answer, including any reasoning, at most 4,500. If a model runs out of room, report "ran out of room" as its reason, because that's a real finding.
- On a "too many requests" reply, wait as long as the reply says, then try once more.
- An existing recording is skipped, so a rerun fills gaps. One failure doesn't stop the run.
- If a key is missing, skip that provider's models and say so. The run still works with one provider.
- The character text follows the spec's "Its character" section, then explains the world's size, directions and scale (a being is about 1 m tall), the vocabulary, the limits from Task 4, and one instruction about quality: *one idea per passage, carried through; leave empty space.* It includes **no sample passage**, so we see the AI's own ideas.

Six scenes, each a short world report followed by journal lines:

1. **Genesis.** Darkness, a bare island, an empty journal.
2. **The fallen arch.** It made an arch it loved. Last night's wind brought it down.
3. **Third day of an obsession.** Two days of rings, each better than the last, and it's beginning to tire of them.
4. **Anger.** It looked at everything it had made and found it timid.
5. **Tenderness.** A quiet evening, and one small pool it's fond of.
6. **Something that should not stand.** It wonders what the rules of this place really are.

- [ ] **Step 1: Write the failing tests**

```ts
test('a second thought waits for the minute to pass', () => {
  const a = new Allowance(groqMind, clock); a.record(7500)
  expect(a.waitFor(7500)).toBe(60_000)
  clock.advance(60_000); expect(a.waitFor(7500)).toBe(0)
})
test('the free daily limit is never crossed', () => {
  const a = new Allowance(groqMind, clock)
  for (let i = 0; i < 26; i++) { a.record(7500); clock.advance(60_000) }   // 195,000 of 200,000
  expect(a.waitFor(7500)).toBeNull()
})
test('the prompt fits its share', () => {
  // four characters is roughly one token; leave a margin
  for (const scene of scenes) expect((character + schemaText + scene.text).length / 4).toBeLessThan(2700)
})
test('a busy reply is reported with its wait', async () => { /* fetcher returns 429, retry-after 12: expect ok false, retryAfter 12 */ })
test('one failure leaves the other recordings in place', async () => { /* fake fails one of 18: expect 17 files, 1 reported failure */ })
test('a rerun asks only for what is missing', async () => { /* after the run above: expect exactly 1 call */ })
test('a missing key skips that provider only', async () => { /* no GEMINI_API_KEY: expect 12 files and a note */ })
test('recordings never contain a key', async () => { /* keys set to 'test-secret': expect no file contains it */ })
```

- [ ] **Step 2: Run `npm test`.** Expected: FAIL, modules missing.
- [ ] **Step 3: Implement the five files.** Run `npm test`. Expected: PASS, with no network use.
- [ ] **Step 4: Justin creates two free accounts and keys**, at Google AI Studio and Groq, **without adding a payment card**. The keys go into a `.env` file that git ignores, never into chat.
- [ ] **Step 5: Run `npm run rehearse`** (`node --env-file=.env rehearsal/run.ts`). Expected: up to 18 recordings and a table of time, tokens and refusals per model. Groq's limits mean about one thought a minute per model.
- [ ] **Step 6: Commit** `feat: rehearse the god with three free models`, including the recordings, so later work needs no AI calls.

---

### Task 6: Judge them blind (Test 2)

**Files:**
- Create: `gallery.html`, `src/viewer/gallery.ts`
- Test: `tests/gallery.test.ts`

**Interfaces:**
- Consumes: `public/rehearsals/index.json`, the recordings, and the page's `?passage=`, `&t=` and `&speed=` options.
- Produces: `blindOrder(scene: string, mindIds: string[]): string[]`, a repeatable shuffle that differs between scenes.

**Decisions:**
- One scene at a time, with the three versions labelled A, B and C. Show one large viewer at a time with buttons to switch, because three live worlds at once would be too slow.
- Each version gets a mark from 1 to 5 for "would I keep watching?" Marks are kept in the browser.
- Model names and the god's stated intent stay hidden until all six scenes are marked. Then a table shows the average mark, seconds per thought and refusals for each model.

- [ ] **Step 1: Write the failing tests:** `blindOrder` returns the same order for the same scene, contains all three models, and doesn't give one model the same letter in all six scenes.
- [ ] **Step 2: Run `npm test`.** Expected: FAIL. Implement, then rerun. Expected: PASS.
- [ ] **Step 3: Build the page.** Check that no model name appears on screen before the reveal, and that a missing recording shows "no answer" and can be skipped.
- [ ] **Step 4: Justin watches and marks all six scenes.**
- [ ] **Step 5: Write up both verdicts** in `docs/stage-0-results.md`: frame rates, marks, speed, refusals, what surprised us, and which model to start Stage 1 with.
- [ ] **Step 6: Commit** `feat: blind gallery and stage 0 results`

**Verdict 2, Justin's call:**

| Question | Pass |
|---|---|
| Would you keep watching? | At least one model averages 3.5 or better |
| Do the scenes feel different from each other? | Anger and tenderness can be told apart without the words |
| Can it speak our language? | That model has fewer than 1 in 10 instructions refused |

Start Stage 1 with the model that scores best, and keep the runner-up as the backup. If none passes, revise the vocabulary and character text once and rehearse again. If that fails too, stop and rethink how the god creates.

## Order

Tasks 1, 2 and 3 settle Test 1. **Pause there for verdict 1.** Tasks 4, 5 and 6 settle Test 2. Neither test costs anything.
