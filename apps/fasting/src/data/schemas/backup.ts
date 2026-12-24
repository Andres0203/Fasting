import { z } from 'zod'
import { fastSessionSchema } from './fast-session'
import { journalEntrySchema } from './journal'
import { utcInstantSchema } from './primitives'

// A file the person keeps. Holds records only: no access codes, credentials, drafts or photos.
export const backupSchema = z.strictObject({
  app: z.literal('ritmo'),
  format: z.literal(1),
  exportedAt: utcInstantSchema,
  fasting: z.array(fastSessionSchema),
  journal: z.array(journalEntrySchema),
  /** Absent: never chosen. null: the goal was turned off. */
  hydrationGoalMl: z.int().min(1).max(10000).nullable().optional(),
}).refine(file => [file.fasting, file.journal].every(rows => new Set(rows.map(row => row.id)).size === rows.length))

export type Backup = z.infer<typeof backupSchema>

export const encryptedBackupSchema = z.strictObject({
  app: z.literal('ritmo'),
  format: z.literal(1),
  encrypted: z.strictObject({ salt: z.base64(), iv: z.base64(), data: z.base64() }),
})

/** What restoring a set of records would do, or did. */
export type RestoreCount = { added: number; replaced: number; kept: number; same: number; rejected: number }
