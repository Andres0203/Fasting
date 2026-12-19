import type { Transaction } from 'dexie'
import { DomainError } from '../../errors/domain-error'
import {
  dietaryPreferenceSchema, fastingPreferenceSchema, goalSchema, healthProfileSchema, measurementSchema, profileSchema, validate,
} from '../../schemas'
import { canonicalInstant } from '../../schemas/operations/common'
import type { HealthStaging, KitchenStaging } from '../../schemas/operations/staging'
import { canonicalJson } from '../canonical'

export const healthTargets = {
  profile: { table: 'profiles', schema: profileSchema },
  goal: { table: 'goals', schema: goalSchema },
  measurement: { table: 'measurements', schema: measurementSchema },
  fasting_preference: { table: 'fastingPreferences', schema: fastingPreferenceSchema },
  health_profile: { table: 'healthProfiles', schema: healthProfileSchema },
} as const
export const kitchenTargets = {
  dietary_preference: { table: 'dietaryPreferences', schema: dietaryPreferenceSchema },
} as const

const targets = { ...healthTargets, ...kitchenTargets }
type LocalStaging = HealthStaging | KitchenStaging
type Change = LocalStaging['payload'][number]

function owner(record: Change['record']) {
  return 'profileId' in record ? record.profileId : record.id
}

function identity(record: Change['record']) {
  return 'id' in record ? record.id : record.profileId
}

function normalizedRecord(record: Change['record']) {
  return {
    ...record, createdAt: canonicalInstant(record.createdAt), updatedAt: canonicalInstant(record.updatedAt),
    ...('measuredAt' in record && typeof record.measuredAt === 'string'
      ? { measuredAt: canonicalInstant(record.measuredAt) } : {}),
  }
}

function ordered(staging: LocalStaging) {
  return (Object.keys(staging.domain === 'health' ? healthTargets : kitchenTargets) as Change['entityType'][])
    .flatMap(type => staging.payload.filter(change => change.entityType === type))
}

async function requireHealthProfile(tx: Transaction, staging: HealthStaging, beforeWrite: boolean) {
  if (beforeWrite && staging.payload.some(change => change.entityType === 'profile')) return
  const raw = await tx.table('profiles').get(staging.profileId)
  if (raw === undefined) throw new DomainError('NOT_FOUND')
  canonicalJson(raw)
  if (validate(profileSchema, raw).id !== staging.profileId) throw new DomainError('CONFLICT')
}

export async function applyRecords(tx: Transaction, staging: LocalStaging) {
  if (staging.domain === 'health') await requireHealthProfile(tx, staging, true)
  const writes = []
  for (const change of ordered(staging)) {
    const { table: name, schema } = targets[change.entityType]
    const table = tx.table<unknown, string>(name)
    const raw = await table.get(change.entityId)
    let record: Change['record'] = change.record
    if (change.action === 'create') {
      if (raw !== undefined) throw new DomainError('CONFLICT')
    } else {
      if (raw === undefined) throw new DomainError('NOT_FOUND')
      canonicalJson(raw)
      const stored = validate(schema, raw)
      if (owner(stored) !== staging.profileId || identity(stored) !== change.entityId
        || stored.revision !== change.expectedRevision) throw new DomainError('CONFLICT')
      if (canonicalInstant(stored.createdAt) !== record.createdAt) throw new DomainError('VALIDATION_ERROR')
      record = { ...record, createdAt: stored.createdAt }
    }
    writes.push({ table, record, change })
  }

  for (const { table, record, change } of writes) {
    if (change.action === 'create') await table.add(record)
    else await table.put(record)
  }
  return writes.map(({ record, change }) => ({
    entityType: change.entityType,
    entityId: change.entityId,
    action: change.action,
    previousRevision: change.expectedRevision,
    resultingRevision: record.revision,
  }))
}

export async function verifyRecords(tx: Transaction, staging: LocalStaging) {
  if (staging.domain === 'health') await requireHealthProfile(tx, staging, false)
  for (const change of staging.payload) {
    const { table, schema } = targets[change.entityType]
    const raw = await tx.table(table).get(change.entityId)
    canonicalJson(raw)
    const stored = validate(schema, raw)
    if (owner(stored) !== staging.profileId || identity(stored) !== change.entityId
      || stored.revision !== change.record.revision
      || canonicalJson(normalizedRecord(stored)) !== canonicalJson(change.record)) {
      throw new DomainError('RECOVERY_REQUIRED')
    }
  }
}
