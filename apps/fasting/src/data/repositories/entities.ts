import type Dexie from 'dexie'
import { z } from 'zod'
import type { StorageOptions } from '../databases/local'
import { DomainError } from '../errors/domain-error'
import { storageError } from '../errors/storage-error'
import {
  appStateSchema, appearancePreferenceSchema, consentEventSchema, consentKeySchema, consentSchema,
  dietaryPreferenceSchema, fastingPreferenceSchema, goalSchema, goalStatusSchema, healthProfileSchema,
  initialConsents, measurementSchema, metricKeySchema, metricVisibilitySchema, nextRevision,
  preferencesSchema, profileSchema, uuidSchema, validate,
  type Consent, type ConsentKey, type ConsentEvent, type GoalStatus, type Measurement,
} from '../schemas'

type Metadata = { revision: number; createdAt: string; updatedAt: string }
type Identity = 'id' | 'profileId' | 'metricKey'
type Create<T> = T extends Metadata ? Omit<T, keyof Metadata> : never
type Changes<T> = T extends Metadata ? Partial<Omit<T, Identity | keyof Metadata>> : never

const metadataKeys = ['createdAt', 'updatedAt', 'revision']
const fixedKeys = [...metadataKeys, 'id', 'profileId', 'metricKey']

function rejectProtected(input: unknown, protectedKeys: string[]) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || protectedKeys.some(key => key in input)) {
    throw new DomainError('VALIDATION_ERROR')
  }
}

function context(db: Dexie, options: StorageOptions, check: () => void) {
  return {
    db,
    timestamp: () => (options.now?.() ?? new Date()).toISOString(),
    async run<T>(operation: () => Promise<T>) {
      try {
        check()
        return await operation()
      } catch (error) {
        throw storageError(error, 'TRANSACTION_FAILED')
      }
    },
  }
}
type Context = ReturnType<typeof context>

function required<T>(schema: z.ZodType<T>, row: unknown): T {
  if (row === undefined) throw new DomainError('NOT_FOUND')
  return validate(schema, row)
}

// Private to this module. Only the concrete capabilities below are returned to callers.
function editable<T extends Metadata, K extends string | string[]>(ctx: Context, name: string,
  schema: z.ZodType<T>, keySchema: z.ZodType<K>) {
  const table = ctx.db.table<T, K>(name)
  return {
    get: (key: K) => ctx.run(async () => required(schema, await table.get(validate(keySchema, key)))),
    create: (input: Create<T>) => ctx.run(async () => {
      rejectProtected(input, metadataKeys)
      const at = ctx.timestamp()
      const record = validate(schema, { ...input, revision: 1, createdAt: at, updatedAt: at })
      await table.add(record)
      return record
    }),
    update: (key: K, expectedRevision: number, changes: Changes<T>) => ctx.run(() =>
      ctx.db.transaction('rw', table, async () => {
        rejectProtected(changes, fixedKeys)
        const current = required(schema, await table.get(validate(keySchema, key)))
        const revision = nextRevision(expectedRevision, current.revision)
        const record = validate(schema, { ...current, ...changes, revision, updatedAt: ctx.timestamp() })
        await table.put(record)
        return record
      })),
  }
}

function list<T>(schema: z.ZodType<T>, rows: unknown[]) {
  return rows.map(row => validate(schema, row))
}

// The schema accepts seconds without a fraction or with arbitrary fractional precision.
// Strip trailing zeroes only in the sort key, keeping every significant digit.
function instantKey(utc: string) {
  const time = utc.slice(0, -1)
  return time.includes('.') ? time.replace(/0+$/, '').replace(/\.$/, '') : time
}

function chronological<T>(rows: T[], instant: (row: T) => string) {
  return rows.sort((a, b) => {
    const left = instantKey(instant(a))
    const right = instantKey(instant(b))
    return left < right ? -1 : left > right ? 1 : 0
  })
}

export function healthRepositories(db: Dexie, options: StorageOptions, check: () => void) {
  const ctx = context(db, options, check)
  return {
    profiles: editable(ctx, 'profiles', profileSchema, uuidSchema),
    goals: {
      ...editable(ctx, 'goals', goalSchema, uuidSchema),
      byStatus: (profileId: string, status: GoalStatus) => ctx.run(async () => {
        const key = [validate(uuidSchema, profileId), validate(goalStatusSchema, status)]
        return list(goalSchema, await db.table('goals').where('[profileId+status]').equals(key).toArray())
      }),
    },
    measurements: {
      ...editable(ctx, 'measurements', measurementSchema, uuidSchema),
      byType: (profileId: string, type: Measurement['type']) => ctx.run(async () => {
        const prefix = [validate(uuidSchema, profileId), validate(measurementSchema.shape.type, type)]
        const rows = await db.table('measurements').where('[profileId+type+measuredAt]')
          .between(prefix, [...prefix, []]).toArray()
        return chronological(list(measurementSchema, rows), row => row.measuredAt)
      }),
    },
    fastingPreferences: editable(ctx, 'fastingPreferences', fastingPreferenceSchema, uuidSchema),
    healthProfiles: editable(ctx, 'healthProfiles', healthProfileSchema, uuidSchema),
  }
}

export function kitchenRepositories(db: Dexie, options: StorageOptions, check: () => void) {
  return { dietaryPreferences: editable(context(db, options, check), 'dietaryPreferences', dietaryPreferenceSchema, uuidSchema) }
}

export function coreRepositories(db: Dexie, options: StorageOptions, check: () => void) {
  const ctx = context(db, options, check)
  const consents = db.table<Consent, [string, ConsentKey]>('consents')
  const events = db.table<ConsentEvent, string>('consentEvents')
  const consentId = z.tuple([uuidSchema, consentKeySchema])
  const readConsent = async (profileId: string, key: ConsentKey) =>
    required(consentSchema, await consents.get(validate(consentId, [profileId, key])))
  return {
    appState: editable(ctx, 'appState', appStateSchema, z.literal('app')),
    preferences: editable(ctx, 'preferences', preferencesSchema, uuidSchema),
    appearance: editable(ctx, 'appearance', appearancePreferenceSchema, uuidSchema),
    metricVisibility: {
      ...editable(ctx, 'metricVisibility', metricVisibilitySchema, z.tuple([uuidSchema, metricKeySchema])),
      byProfile: (profileId: string) => ctx.run(async () => list(metricVisibilitySchema,
        await db.table('metricVisibility').where('profileId').equals(validate(uuidSchema, profileId)).toArray())),
    },
    consents: {
      get: (profileId: string, key: ConsentKey) => ctx.run(() => readConsent(profileId, key)),
      byProfile: (profileId: string) => ctx.run(async () => list(consentSchema,
        await consents.where('profileId').equals(validate(uuidSchema, profileId)).toArray())),
      initialize: (profileId: string, policyVersion: string) => ctx.run(() =>
        db.transaction('rw', consents, async () => {
          const defaults = initialConsents(profileId, policyVersion, ctx.timestamp())
          const existing = list(consentSchema, await consents.where('profileId').equals(profileId).toArray())
          const keys = new Set(existing.map(row => row.consentKey))
          for (const row of defaults) {
            if (!keys.has(row.consentKey)) await consents.add(row)
          }
        })),
      change: (profileId: string, key: ConsentKey, expectedRevision: number, enabled: boolean, policyVersion: string) =>
        ctx.run(() => db.transaction('rw', consents, events, async () => {
          const current = await readConsent(profileId, key)
          const revision = nextRevision(expectedRevision, current.revision)
          const at = ctx.timestamp()
          const updated = validate(consentSchema, { ...current, enabled, policyVersion, revision, updatedAt: at })
          if (current.enabled === enabled && current.policyVersion === policyVersion) return current
          const event = validate(consentEventSchema, {
            id: options.newEventId?.() ?? globalThis.crypto.randomUUID(), profileId, consentKey: key,
            previousValue: current.enabled, newValue: enabled, policyVersion, occurredAt: at,
          })
          await consents.put(updated)
          await events.add(event)
          return updated
        })),
    },
    consentEvents: {
      get: (id: string) => ctx.run(async () => required(consentEventSchema, await events.get(validate(uuidSchema, id)))),
      byProfile: (profileId: string) => ctx.run(async () => {
        const id = validate(uuidSchema, profileId)
        const rows = await events.where('[profileId+occurredAt]').between([id], [id, []]).toArray()
        return chronological(list(consentEventSchema, rows), row => row.occurredAt)
      }),
    },
  }
}
