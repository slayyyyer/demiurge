import { CELL, CHUNK, CHUNKS, Field, ORIGIN } from '../shared/field.ts'
import type { Vec3 } from '../shared/passage.ts'

/** The furthest a point slides between two updates, in metres. */
export const MOST_TRAVEL = 1.5

/** Remembers the clay as it was last drawn, so each new surface can slide out from where the old one was. */
export class LastClay {
  private readonly field = new Field()

  remember(field: Field, chunks: number[]): void {
    for (const chunk of chunks) {
      const at = [chunk % CHUNKS[0], Math.floor(chunk / (CHUNKS[0] * CHUNKS[2])), Math.floor(chunk / CHUNKS[0]) % CHUNKS[2]]
      const min = at.map((c, a) => ORIGIN[a] + (c * CHUNK + 0.5) * CELL) as Vec3
      this.field.copyFrom(field, { min, max: min.map(v => v + (CHUNK - 1) * CELL) as Vec3 })
    }
  }

  /** How far the surface moved outward to reach this point of it. */
  travelTo(field: Field, p: Vec3): number {
    return Math.min(MOST_TRAVEL, Math.max(-MOST_TRAVEL, this.field.distanceAt(p) - field.distanceAt(p)))
  }
}
