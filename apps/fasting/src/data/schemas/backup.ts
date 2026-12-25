import { z } from 'zod'
import { fastSessionSchema } from './fast-session'
import { fastingPreferenceSchema } from './fasting'
import { goalSchema, profileSchema } from './health'
import { appearancePreferenceSchema, metricVisibilitySchema, preferencesSchema } from './preferences'
import { journalEntrySchema } from './journal'
import { kitchenRecordSchema } from './kitchen'
import { lifeRecordSchema } from './life'
import { utcInstantSchema, uuidSchema } from './primitives'

const profileData = z.strictObject({
  profile: profileSchema.nullable(),
  fasting: fastingPreferenceSchema.nullable(),
  goal: goalSchema.nullable(),
  appearance: appearancePreferenceSchema.nullable(),
  preferences: preferencesSchema.nullable(),
  metrics: z.array(metricVisibilitySchema),
})

export type ProfileData = z.infer<typeof profileData>

// A file the person keeps. Holds records only: no access codes, credentials, drafts or photos.
export const backupSchema = z.strictObject({
  app: z.literal('ritmo'),
  format: z.literal(1),
  exportedAt: utcInstantSchema,
  /** Random id of the installation that made the copy. Absent in older copies. Never sent anywhere. */
  owner: uuidSchema.optional(),
  fasting: z.array(fastSessionSchema),
  journal: z.array(journalEntrySchema),
  /** Absent: never chosen. null: the goal was turned off. */
  hydrationGoalMl: z.int().min(1).max(10000).nullable().optional(),
  /** Absent in copies made before the profile was included. */
  profile: profileData.optional(),
  /** Absent in copies made before the kitchen existed. */
  kitchen: z.array(kitchenRecordSchema).optional(),
  /** Absent in copies made before Ritmo Life existed. */
  life: z.array(lifeRecordSchema).optional(),
}).refine(file => [file.fasting, file.journal, file.kitchen ?? [], file.life ?? []].every(rows => new Set(rows.map(row => row.id)).size === rows.length))

export type Backup = z.infer<typeof backupSchema>

export const encryptedBackupSchema = z.strictObject({
  app: z.literal('ritmo'),
  format: z.literal(1),
  encrypted: z.strictObject({ salt: z.base64(), iv: z.base64(), data: z.base64() }),
})

/** What restoring a set of records would do, or did. */
export type RestoreCount = { added: number; replaced: number; kept: number; same: number; rejected: number }
