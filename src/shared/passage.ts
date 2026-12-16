import { z } from 'zod'

const n = z.number()
const vec3 = z.tuple([n, n, n])
const timing = { start: n, duration: n }

export const FormSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('ball'), radius: n }),
  z.object({ kind: z.literal('block'), width: n, height: n, depth: n }),
  z.object({ kind: z.literal('column'), radius: n, height: n }),
  z.object({ kind: z.literal('cone'), radius: n, height: n }),
  z.object({ kind: z.literal('mound'), radius: n, height: n }),
  z.object({ kind: z.literal('ring'), radius: n, thickness: n }),
  z.object({ kind: z.literal('arch'), width: n, height: n, thickness: n }),
  z.object({ kind: z.literal('path'), points: z.array(vec3), thickness: n }),
])

export const ShapeStepSchema = z.object({
  verb: z.literal('shape'), mode: z.enum(['add', 'carve']), form: FormSchema, at: vec3, turn: n,
  substance: z.string(), softness: n, roughness: n,
  repeat: z.object({ count: n, offset: vec3, turn: n }).nullable(), ...timing,
})
export const SubstanceStepSchema = z.object({ verb: z.literal('substance'), name: z.string(), color: z.string(), shine: n, glow: n })
export const SkyStepSchema = z.object({
  verb: z.literal('sky'), sunHeight: n, sunDirection: n, sunColor: z.string(), skyColor: z.string(), fog: n, ...timing,
})
export const SpeakStepSchema = z.object({ verb: z.literal('speak'), start: n, words: z.string() })
export const StepSchema = z.discriminatedUnion('verb', [ShapeStepSchema, SubstanceStepSchema, SkyStepSchema, SpeakStepSchema])
export const PassageSchema = z.object({ intent: z.string(), steps: z.array(StepSchema) })

export type Vec3 = [number, number, number]
export type Form = z.infer<typeof FormSchema>
export type ShapeStep = z.infer<typeof ShapeStepSchema>
export type SubstanceStep = z.infer<typeof SubstanceStepSchema>
export type SkyStep = z.infer<typeof SkyStepSchema>
export type SpeakStep = z.infer<typeof SpeakStepSchema>
export type Step = z.infer<typeof StepSchema>
export type Passage = z.infer<typeof PassageSchema>
