import { z } from 'zod'
import { consentSchema } from '../core'
import { revisionSchema, uuidSchema } from '../primitives'
import { canonicalInstant, consentIdSchema, operationInstantSchema } from './common'

const metadata = {
  entityType: z.literal('consent'),
  entityId: consentIdSchema,
  policyVersion: consentSchema.shape.policyVersion,
  record: consentSchema.transform(record => ({
    ...record, createdAt: canonicalInstant(record.createdAt), updatedAt: canonicalInstant(record.updatedAt),
  })),
}

const absent = {
  action: z.literal('create'), expectedRevision: z.null(), previousValue: z.null(), previousPolicyVersion: z.null(),
}
const existing = {
  action: z.literal('update'), expectedRevision: revisionSchema,
  previousPolicyVersion: consentSchema.shape.policyVersion,
}
const event = { eventId: uuidSchema, occurredAt: operationInstantSchema }

const grant = z.discriminatedUnion('action', [
  z.strictObject({
    ...metadata, ...event, ...absent, intent: z.literal('grant'), newValue: z.literal(true), policyAccepted: z.literal(true),
  }),
  z.strictObject({
    ...metadata, ...event, ...existing, intent: z.literal('grant'), previousValue: z.literal(false),
    newValue: z.literal(true), policyAccepted: z.literal(true),
  }),
])
const revoke = z.discriminatedUnion('action', [
  z.strictObject({ ...metadata, ...event, ...absent, intent: z.literal('revoke'), newValue: z.literal(false) }),
  z.strictObject({
    ...metadata, ...event, ...existing, intent: z.literal('revoke'), previousValue: z.boolean(), newValue: z.literal(false),
  }).refine(change => change.previousPolicyVersion === change.policyVersion),
])

export const consentStagingChangeSchema = z.discriminatedUnion('intent', [
  z.strictObject({
    ...metadata, ...absent, intent: z.literal('initialize'), newValue: z.literal(false),
    eventId: z.null(), occurredAt: z.null(),
  }),
  grant,
  revoke,
  z.strictObject({
    ...metadata, ...event, ...existing, intent: z.literal('renew'),
    previousValue: z.literal(true), newValue: z.literal(true), policyAccepted: z.literal(true),
  }).refine(change => change.previousPolicyVersion !== change.policyVersion),
]).refine(({ entityId, record, expectedRevision, newValue, policyVersion }) => (
  record.profileId === entityId.profileId && record.consentKey === entityId.consentKey
  && record.revision === (expectedRevision ?? 0) + 1
  && record.enabled === newValue && record.policyVersion === policyVersion
))

export type ConsentStagingChange = z.infer<typeof consentStagingChangeSchema>
