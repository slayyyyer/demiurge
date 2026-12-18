import type { Recording } from '../../rehearsal/run.ts'
import { blindOrder, sceneIds, tally, type Marks } from './blind.ts'

const find = <T extends HTMLElement>(id: string) => document.getElementById(id) as T
const bar = find('bar'), viewer = find<HTMLIFrameElement>('viewer'), note = find('note'), results = find('results'), before = find('before')
const place = find('place'), letters = find('letters'), marksRow = find('marks'), context = find<HTMLButtonElement>('context')
const back = find<HTMLButtonElement>('back'), next = find<HTMLButtonElement>('next'), reveal = find<HTMLButtonElement>('reveal')

const BEFORE: Record<string, string> = {
  'genesis': 'Nothing. Darkness, bare clay, a still sea. It has never made anything.',
  'fallen-arch': 'It had made an arch it loved. Wind brought it down in the night.',
  'obsession': 'It has spent three days making rings, each better than the last, and is beginning to tire of them.',
  'anger': 'It looked at everything it had made, found it timid, and pressed it all back into the ground.',
  'tenderness': 'A quiet evening. It is fond of one small, uneven pool it made long ago.',
  'should-not-stand': 'It has noticed that everything falls, and wonders what it has been obeying.',
}
const STORE = 'demiurge-marks', FOLDER = 'rehearsals/'
const read = async (path: string): Promise<any> => { try { return await (await fetch(path, { cache: 'no-store' })).json() } catch { return null } }

function make<K extends keyof HTMLElementTagNameMap>(tag: K, text: string, parent: HTMLElement) {
  const e = document.createElement(tag)
  e.textContent = text
  parent.append(e)
  return e
}
function table(parent: HTMLElement, heads: string[], rows: string[][]) {
  const t = make('table', '', parent), top = make('tr', '', t)
  for (const h of heads) make('th', h, top).scope = 'col'
  for (const row of rows) { const r = make('tr', '', t); for (const cell of row) make('td', cell, r) }
}

async function begin() {
  const names: unknown = await read(`${FOLDER}index.json`)
  const found: (Recording | null)[] = await Promise.all((Array.isArray(names) ? names : []).map(n => read(FOLDER + n)))
  const recordings = found.filter(r => r !== null)
  if (!recordings.length) { note.textContent = 'There are no rehearsals to watch yet. Run "npm run rehearse" first, then reload this page.'; return }

  const mindIds = [...new Set(recordings.map(r => r.mind))]
  const recordingOf = (scene: string, mind: string) => recordings.find(r => r.scene === scene && r.mind === mind && r.passage.steps.length)
  let marks: Marks = {}
  try { marks = JSON.parse(localStorage.getItem(STORE) ?? '{}') ?? {} } catch { /* start again without old marks */ }
  let at = 0, letter = 0, playing = ''

  const keyOf = (scene: string, mind: string) => `${scene}--${mind}`
  // A missing answer can't be marked, so it doesn't hold up the reveal.
  const settled = (scene: string, mind: string) => !recordingOf(scene, mind) || marks[keyOf(scene, mind)] > 0

  const letterButtons = mindIds.map((_, i) => {
    const b = make('button', '', letters)
    b.onclick = () => { letter = i; show() }
    return b
  })
  const markButtons = [1, 2, 3, 4, 5].map(mark => {
    const b = make('button', String(mark), marksRow)
    b.onclick = () => {
      marks[keyOf(sceneIds[at], blindOrder(sceneIds[at], mindIds)[letter])] = mark
      try { localStorage.setItem(STORE, JSON.stringify(marks)) } catch { /* marks still last until the page closes */ }
      show()
    }
    return b
  })

  function show() {
    const scene = sceneIds[at], order = blindOrder(scene, mindIds), mind = order[letter], answer = recordingOf(scene, mind)
    place.textContent = `Scene ${at + 1} of ${sceneIds.length}`
    back.disabled = at === 0
    next.disabled = at === sceneIds.length - 1
    before.textContent = BEFORE[scene]
    letterButtons.forEach((b, i) => {
      const done = marks[keyOf(scene, order[i])] > 0
      b.textContent = 'ABC'[i] + (done ? ' ✓' : '')
      b.ariaLabel = `Version ${'ABC'[i]}${done ? ', marked' : ''}`
      b.ariaPressed = String(i === letter)
    })
    markButtons.forEach((b, i) => { b.disabled = !answer; b.ariaPressed = String(marks[keyOf(scene, mind)] === i + 1) })
    const left = sceneIds.reduce((n, s) => n + mindIds.filter(m => !settled(s, m)).length, 0)
    reveal.disabled = left > 0
    reveal.textContent = left ? `${left} left to mark` : 'Show who made what'
    note.hidden = Boolean(answer)
    note.textContent = `No answer from version ${'ABC'[letter]} in this scene. Carry on with the others.`
    viewer.hidden = !answer
    const wanted = answer ? keyOf(scene, mind) : ''
    if (wanted !== playing) {
      playing = wanted
      // replace() keeps the browser's Back button on the page rather than on earlier versions.
      viewer.contentWindow?.location.replace(answer ? `./?passage=${encodeURIComponent(`${FOLDER}${wanted}.json`)}` : 'about:blank')
    }
  }

  back.onclick = () => { at--; letter = 0; show() }
  next.onclick = () => { at++; letter = 0; show() }
  context.onclick = () => { before.hidden = !before.hidden; context.ariaPressed = String(!before.hidden) }
  reveal.onclick = () => {
    bar.hidden = viewer.hidden = note.hidden = before.hidden = true
    viewer.contentWindow?.location.replace('about:blank')
    results.hidden = false
    make('h2', 'How they did', results)
    table(results, ['Model', 'Average mark', 'Scenes answered', 'Seconds per thought', 'Instructions refused'], tally(recordings, marks).map(t =>
      [t.mind, t.mark.toFixed(1), `${t.answers} of ${sceneIds.length}`, t.seconds.toFixed(0), `${(t.refused * 100).toFixed(0)}%`]))
    for (const scene of sceneIds) {
      make('h2', BEFORE[scene], results)
      table(results, ['', 'Model', 'Mark', 'What it wanted'], blindOrder(scene, mindIds).map((mind, i) =>
        ['ABC'[i], mind, String(marks[keyOf(scene, mind)] ?? '–'), recordingOf(scene, mind)?.passage.intent ?? 'No answer']))
    }
    results.tabIndex = -1
    results.focus()
  }
  bar.hidden = false
  show()
}

void begin()
