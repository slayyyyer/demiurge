import type { Passage, Vec3 } from '../shared/passage.ts'
import { Player, type Frame } from '../shared/player.ts'
import { buildSurface } from './surface.ts'
import { LastClay } from './travel.ts'

/** Numbers per vertex: position, normal, openness, material, travel. */
const STRIDE = 9
export type ChunkMesh = { chunk: number; vertices: Float32Array; indices: Uint32Array }
export type ToWorker = { type: 'load'; passage: Passage } | { type: 'seek'; seconds: number; eye: Vec3 }
export type FromWorker =
  | { type: 'loaded'; length: number }
  | { type: 'frame'; seconds: number; frame: Frame; meshes: ChunkMesh[]; eyeClearance: number; workMs: number }

let player: Player | null = null
const last = new LastClay()
const send = (message: FromWorker, transfer: Transferable[] = []) => postMessage(message, { transfer })

onmessage = ({ data }: MessageEvent<ToWorker>) => {
  if (data.type === 'load') {
    player = new Player(data.passage)
    return send({ type: 'loaded', length: player.length })
  }
  if (!player) return
  const began = performance.now(), frame = player.seek(data.seconds), field = player.field
  const meshes = frame.chunks.map((chunk): ChunkMesh => {
    const s = buildSurface(field, chunk), count = s.materials.length, vertices = new Float32Array(count * STRIDE)
    for (let i = 0; i < count; i++) {
      vertices.set(s.positions.subarray(i * 3, i * 3 + 3), i * STRIDE)
      vertices.set(s.normals.subarray(i * 3, i * 3 + 3), i * STRIDE + 3)
      vertices[i * STRIDE + 6] = s.openness[i]
      vertices[i * STRIDE + 7] = s.materials[i]
      vertices[i * STRIDE + 8] = last.travelTo(field, [s.positions[i * 3], s.positions[i * 3 + 1], s.positions[i * 3 + 2]])
    }
    return { chunk, vertices, indices: s.indices }
  })
  last.remember(field, frame.chunks)
  send({ type: 'frame', seconds: data.seconds, frame, meshes, eyeClearance: field.distanceAt(data.eye), workMs: performance.now() - began },
    meshes.flatMap(m => [m.vertices.buffer, m.indices.buffer]))
}
