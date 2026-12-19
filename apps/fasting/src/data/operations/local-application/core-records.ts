import type { Transaction } from 'dexie'
import { DomainError } from '../../errors/domain-error'
import { preferencesSchema, validate } from '../../schemas'
import { canonicalInstant } from '../../schemas/operations/common'
import type { CoreStaging } from '../../schemas/operations/staging'
import { canonicalJson } from '../canonical'
import { comparableAppState } from './core-transitions'
import { applyConsent, verifyConsent } from './core-consents'

type RoutineChange = Extract<CoreStaging['payload'][number], { entityType: 'routine_preference' }>

export async function applyCoreRecords(tx: Transaction, staging: CoreStaging) {
  for (const change of staging.payload) {
    switch (change.entityType) {
      case 'routine_preference':
        await applyRoutine(tx, change)
        break
      case 'consent':
        await applyConsent(tx, change)
        break
      case 'app_state':
        throw new DomainError('VALIDATION_ERROR')
    }
  }
}

function decodePreferences(raw: unknown) {
  canonicalJson(raw)
  return validate(preferencesSchema, raw)
}

async function applyRoutine(tx: Transaction, change: RoutineChange) {
  const table = tx.table<unknown, string>('preferences')
  const raw = await table.get(change.entityId)
  if (change.action === 'create') {
    if (raw !== undefined) throw new DomainError('CONFLICT')
    await table.add(decodePreferences({ ...change.record, metricsHidden: false }))
    return
  }
  if (raw === undefined) throw new DomainError('NOT_FOUND')
  const previous = decodePreferences(raw)
  if (previous.profileId !== change.entityId || previous.revision !== change.expectedRevision) {
    throw new DomainError('CONFLICT')
  }
  if (canonicalInstant(previous.createdAt) !== change.record.createdAt) throw new DomainError('VALIDATION_ERROR')
  await table.put(decodePreferences({
    ...previous,
    routineType: change.record.routineType,
    usualSleepTime: change.record.usualSleepTime,
    usualWakeTime: change.record.usualWakeTime,
    usualMealCount: change.record.usualMealCount,
    revision: change.record.revision,
    updatedAt: change.record.updatedAt,
  }))
}

export async function verifyCoreRecords(tx: Transaction, staging: CoreStaging) {
  for (const change of staging.payload) {
    if (change.entityType === 'routine_preference') {
      const { metricsHidden: _independent, ...row } = decodePreferences(await tx.table('preferences').get(change.entityId))
      const normalized = { ...row, createdAt: canonicalInstant(row.createdAt), updatedAt: canonicalInstant(row.updatedAt) }
      if (canonicalJson(normalized) !== canonicalJson(change.record)) throw new DomainError('RECOVERY_REQUIRED')
    } else if (change.entityType === 'consent') {
      await verifyConsent(tx, change)
    } else {
      const raw = await tx.table('appState').get(change.entityId)
      canonicalJson(raw)
      if (canonicalJson(comparableAppState(raw)) !== canonicalJson(change.record)) throw new DomainError('RECOVERY_REQUIRED')
    }
  }
}
