import { z } from 'zod'
import { editableMetadata, localTimeSchema, timezoneSchema, uuidSchema } from './primitives'
import { fastingModeSchema } from './enums'

export const fastingMinutesSchema = z.int().min(600).max(960).multipleOf(30)

const fields = { profileId: uuidSchema, timezone: timezoneSchema, ...editableMetadata }

export const fastingPreferenceSchema = z.discriminatedUnion('mode', [
  z.strictObject({
    ...fields,
    mode: fastingModeSchema.extract(['flexible']),
    fastingMinutes: fastingMinutesSchema,
    usualStartTime: z.null(),
  }),
  z.strictObject({
    ...fields,
    mode: fastingModeSchema.extract(['habitual']),
    fastingMinutes: fastingMinutesSchema,
    usualStartTime: localTimeSchema,
  }),
  z.strictObject({
    ...fields,
    mode: fastingModeSchema.extract(['disabled']),
    fastingMinutes: z.null(),
    usualStartTime: z.null(),
  }),
])

export type FastingPreference = z.infer<typeof fastingPreferenceSchema>
