import { z } from 'zod'
import { fastingMinutesSchema } from './fasting'
import { editableMetadata, utcInstantSchema, uuidSchema } from './primitives'

// One performed (or ongoing) fast. Elapsed time is always derived from these instants.
export const fastSessionSchema = z.strictObject({
  id: uuidSchema,
  startedAt: utcInstantSchema,
  endedAt: utcInstantSchema.nullable(),
  targetMinutes: fastingMinutesSchema,
  ...editableMetadata,
}).refine(row => row.endedAt === null || Date.parse(row.endedAt) >= Date.parse(row.startedAt), { path: ['endedAt'] })

export type FastSession = z.infer<typeof fastSessionSchema>
