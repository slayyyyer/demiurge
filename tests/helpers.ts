import { makeBareIsland, type Field } from '../src/shared/field.ts'
import type { ShapeStep } from '../src/shared/passage.ts'

export const ball = (over: Partial<ShapeStep> = {}): ShapeStep => ({
  verb: 'shape', mode: 'add', form: { kind: 'ball', radius: 4 }, at: [0, 15, 0], turn: 0,
  substance: 'clay', softness: 0, roughness: 0, repeat: null, start: 0, duration: 10, ...over,
})
const bytes = (a: ArrayBufferView) => Buffer.from(a.buffer, a.byteOffset, a.byteLength)
export const sameClay = (a: Field, b: Field) =>
  bytes(a.distances).equals(bytes(b.distances)) && bytes(a.materials).equals(bytes(b.materials))
const island = makeBareIsland()
export const bare = () => island.clone()
