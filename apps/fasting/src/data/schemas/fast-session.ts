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

// Unsaved time correction, at most one. Values are datetime-local control strings.
export const fastDraftSchema = z.strictObject({
  id: z.literal('editor'),
  kind: z.enum(['start', 'finish', 'record']),
  sessionId: uuidSchema,
  revision: z.int().positive(),
  start: z.string(),
  end: z.string(),
})

export type FastDraft = z.infer<typeof fastDraftSchema>
