import { coreFixture, coreProfileId } from './core-application'
import { consentStagingChangeSchema, type ConsentStagingChange } from '../../apps/fasting/src/data/schemas/operations/consent-staging'
import { coreStagingSchema, type CoreStaging } from '../../apps/fasting/src/data/schemas/operations/staging'
import { operationSchema } from '../../apps/fasting/src/data/schemas/operations/operation'
import type { Consent, ConsentKey } from '../../apps/fasting/src/data/schemas'

export { operationSchema } from '../../apps/fasting/src/data/schemas/operations/operation'

const createdAt = '2026-12-18T07:00:00Z'
export const consentUpdatedAt = '2026-12-18T08:00:00Z'
export const consentOccurredAt = '2026-12-18T08:15:00Z'
export const consentPolicy = 'synthetic-policy-1'

export function consentRecord(consentKey: ConsentKey, overrides: Partial<Consent> = {}): Consent {
  return {
    profileId: coreProfileId, consentKey, enabled: false, policyVersion: consentPolicy,
    revision: 1, createdAt, updatedAt: createdAt, ...overrides,
  }
}

function syntheticId(group: number, index: number) {
  return `${group}0000000-0000-4000-8000-${String(index).padStart(12, '0')}`
}

type Request<I extends ConsentStagingChange['intent']> = {
  intent: I
  key: ConsentKey
  event: number
  previous?: Consent
  policyVersion?: string
}

export function consentChange<I extends ConsentStagingChange['intent']>(
  { intent, key, event, previous, policyVersion = consentPolicy }: Request<I>,
) {
  const active = intent === 'grant' || intent === 'renew'
  return consentStagingChangeSchema.parse({
    entityType: 'consent',
    entityId: { profileId: coreProfileId, consentKey: key },
    intent, action: previous ? 'update' : 'create',
    expectedRevision: previous?.revision ?? null,
    previousValue: previous?.enabled ?? null,
    previousPolicyVersion: previous?.policyVersion ?? null,
    newValue: active, policyVersion,
    ...(active ? { policyAccepted: true } : {}),
    eventId: intent === 'initialize' ? null : syntheticId(3, event),
    occurredAt: intent === 'initialize' ? null : consentOccurredAt,
    record: consentRecord(key, {
      enabled: active, policyVersion, revision: (previous?.revision ?? 0) + 1,
      createdAt: previous?.createdAt ?? createdAt, updatedAt: consentUpdatedAt,
    }),
  }) as Extract<ConsentStagingChange, { intent: I }>
}

export function consentFixture(index: number, ...payload: CoreStaging['payload']) {
  const { operation: baseline, context: baselineContext } = coreFixture()
  const id = syntheticId(4, index)
  const coreStaging = coreStagingSchema.parse({ ...baseline.coreStaging, operationId: id, payload })
  const targets = payload.map(({ entityType, entityId, action, expectedRevision }) => ({
    entityType, entityId, action, expectedRevision,
  }))
  const operation = operationSchema.parse({
    ...baseline, id, coreStaging,
    intent: { ...baseline.intent, core: { targets, sourceDrafts: [] } },
  })
  return { operation, context: { ...baselineContext, operation } }
}
