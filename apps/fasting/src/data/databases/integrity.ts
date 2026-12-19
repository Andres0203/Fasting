import type Dexie from 'dexie'
import type { ZodType } from 'zod'
import { storageError } from '../errors/storage-error'
import { readVersioned } from '../operations/validation'
import { operationSchema } from '../schemas/operations/operation'
import { healthStagingSchema, kitchenStagingSchema } from '../schemas/operations/staging'
import { healthReceiptSchema, kitchenReceiptSchema } from '../schemas/operations/receipts'
import { healthDraftSchema, kitchenDraftSchema } from '../schemas/drafts'
import {
  appStateSchema, appearancePreferenceSchema, consentEventSchema, consentSchema,
  dietaryPreferenceSchema, fastingPreferenceSchema, goalSchema, healthProfileSchema,
  measurementSchema, metricVisibilitySchema, preferencesSchema, profileSchema,
} from '../schemas'

const schemas = {
  core: {
    appState: appStateSchema,
    preferences: preferencesSchema,
    appearance: appearancePreferenceSchema,
    metricVisibility: metricVisibilitySchema,
    consents: consentSchema,
    consentEvents: consentEventSchema,
    operations: operationSchema,
  },
  health: {
    profiles: profileSchema,
    goals: goalSchema,
    measurements: measurementSchema,
    fastingPreferences: fastingPreferenceSchema,
    healthProfiles: healthProfileSchema,
    drafts: healthDraftSchema,
    operationStaging: healthStagingSchema,
    operationReceipts: healthReceiptSchema,
  },
  kitchen: {
    dietaryPreferences: dietaryPreferenceSchema, drafts: kitchenDraftSchema,
    operationStaging: kitchenStagingSchema, operationReceipts: kitchenReceiptSchema,
  },
} satisfies Record<string, Record<string, ZodType>>

export interface IntegrityTableResult {
  table: string
  checked: number
  invalid: number
}

const operationTables = new Set(['operations', 'operationStaging', 'operationReceipts'])

function validRow(table: string, schema: ZodType, row: unknown) {
  if (!operationTables.has(table)) return schema.safeParse(row).success
  try {
    readVersioned(schema, row)
    return true
  } catch {
    return false
  }
}

export async function inspectIntegrity(db: Dexie, domain: keyof typeof schemas, check: () => void) {
  try {
    check()
    const entries = Object.entries(schemas[domain])
    return await db.transaction('r', entries.map(([table]) => table), async () => {
      const results: IntegrityTableResult[] = []
      for (const [table, schema] of entries) {
        const result = { table, checked: 0, invalid: 0 }
        // An unfiltered table cursor includes rows absent from secondary indexes.
        await db.table<unknown>(table).each(row => {
          result.checked++
          if (!validRow(table, schema, row)) result.invalid++
        })
        results.push(result)
      }
      return results
    })
  } catch (error) {
    throw storageError(error, 'TRANSACTION_FAILED')
  }
}
