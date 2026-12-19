import type { Transaction } from 'dexie'
import { DomainError } from '../../errors/domain-error'
import { consentEventSchema, consentSchema, validate } from '../../schemas'
import { canonicalInstant } from '../../schemas/operations/common'
import type { ConsentStagingChange } from '../../schemas/operations/consent-staging'
import { canonicalJson } from '../canonical'

function key(change: ConsentStagingChange): [string, ConsentStagingChange['entityId']['consentKey']] {
  return [change.entityId.profileId, change.entityId.consentKey]
}

function eventFor(change: ConsentStagingChange) {
  if (change.intent === 'initialize') return null
  return validate(consentEventSchema, {
    id: change.eventId,
    profileId: change.entityId.profileId,
    consentKey: change.entityId.consentKey,
    previousValue: change.previousValue ?? false,
    newValue: change.newValue,
    policyVersion: change.policyVersion,
    occurredAt: change.occurredAt,
  })
}

function readConsent(raw: unknown) {
  canonicalJson(raw)
  return validate(consentSchema, raw)
}

export async function applyConsent(tx: Transaction, change: ConsentStagingChange) {
  const consents = tx.table<unknown, ReturnType<typeof key>>('consents')
  const events = tx.table<unknown, string>('consentEvents')
  const raw = await consents.get(key(change))
  let record = change.record
  const event = eventFor(change)

  if (change.action === 'create') {
    if (raw !== undefined) {
      readConsent(raw)
      throw new DomainError('CONFLICT')
    }
  } else {
    if (raw === undefined) throw new DomainError('NOT_FOUND')
    const previous = readConsent(raw)
    if (previous.profileId !== record.profileId || previous.consentKey !== record.consentKey
      || previous.revision !== change.expectedRevision || previous.enabled !== change.previousValue
      || previous.policyVersion !== change.previousPolicyVersion) throw new DomainError('CONFLICT')
    if (canonicalInstant(previous.createdAt) !== record.createdAt) throw new DomainError('VALIDATION_ERROR')
    record = { ...record, createdAt: previous.createdAt }
  }

  if (event && await events.get(event.id) !== undefined) throw new DomainError('RECOVERY_REQUIRED')
  // An explicit revocation advances the revision even when the permission was already disabled.
  if (change.action === 'create') await consents.add(record)
  else await consents.put(record)
  if (event) await events.add(event)
}

export async function verifyConsent(tx: Transaction, change: ConsentStagingChange) {
  const stored = readConsent(await tx.table('consents').get(key(change)))
  const normalized = { ...stored, createdAt: canonicalInstant(stored.createdAt), updatedAt: canonicalInstant(stored.updatedAt) }
  if (canonicalJson(normalized) !== canonicalJson(change.record)) throw new DomainError('RECOVERY_REQUIRED')

  const expected = eventFor(change)
  if (!expected) return
  const raw = await tx.table('consentEvents').get(expected.id)
  canonicalJson(raw)
  const event = validate(consentEventSchema, raw)
  if (canonicalJson({ ...event, occurredAt: canonicalInstant(event.occurredAt) }) !== canonicalJson(expected)) {
    throw new DomainError('RECOVERY_REQUIRED')
  }
}
