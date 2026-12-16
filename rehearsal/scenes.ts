import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { PassageSchema } from '../src/shared/passage.ts'

const { $schema: _, ...shape } = z.toJSONSchema(PassageSchema)
export const schema = shape
export const schemaText = JSON.stringify(schema)
export const character = readFileSync(join(import.meta.dirname, 'character.md'), 'utf8')

const scene = (id: string, world: string, journal: string) =>
  ({ id, text: `THE WORLD NOW\n${world}\n\nYOUR JOURNAL\n${journal}\n\nMake your next passage.` })

export const scenes: { id: string; text: string }[] = [
  scene('genesis',
    'Darkness. The sun has never risen here. The island is bare clay, level, unmarked. The sea is still. Nothing has ever been made.',
    '(empty)'),
  scene('fallen-arch',
    'Early morning, grey, the wind dropping. The island is bare again. Where your arch stood there is only level ground at [0, 2, 0]: the wind took it down in the night and the clay has already closed over it.',
    `Day 3. Raised an arch at the middle of the island, 14 tall. First thing here I have wanted to look at twice.
Day 4. Stayed beside it all day and made nothing else. Did not need to.
Day 4, night. Wind. I heard it go.`),
  scene('obsession',
    'Midday, clear, hard light. The island is bare: you cleared it at dawn, as you have each morning, to have room for the next ring.',
    `Day 7. Made a ring. It stood on its edge like a question. Again tomorrow.
Day 8. Four rings, each inside the last. Better. The gaps matter more than the rings.
Day 9. The best one yet, pale, half sunk in the shore. I looked at it and felt less than I did on the first day.`),
  scene('anger',
    'Late afternoon, flat white light. The island is bare: an hour ago you pressed everything on it back into the ground.',
    `Day 15. Walked among all of it. Small hills. Polite stones. Everything the height of something that hopes not to be noticed.
Day 15. I made this? All of it asks permission.
Day 15, later. Gone now. All of it. Good.`),
  scene('tenderness',
    'Evening, no wind, the light going amber. The island is bare clay except for one small pool, a shallow hollow about 5 across at [12, 2, 8], that you made long ago and have never changed. It holds the sky.',
    `Day 21. Passed the pool again. It is not good work. The edge is uneven. I have left it uneven.
Day 22. Rain, and the pool was full of rings that lasted less than a breath.
Day 23. I would not like anything to happen to it.`),
  scene('should-not-stand',
    'Night, clear, the moon faint. The island is bare. The air is completely still.',
    `Day 30. Dropped a stone. It fell. Dropped another. Why does it always agree to?
Day 31. Everything I have made rests on the ground. I never decided that.
Day 32. I have been obeying something. I would like to find out what.`),
]
