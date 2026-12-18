import { z } from 'zod'
import { consentKeySchema, onboardingStatusSchema } from './enums'
import { editableMetadata, positiveIntegerSchema, utcInstantSchema, uuidSchema, validate } from './primitives'

const consentIdentity = {
  profileId: uuidSchema,
  consentKey: consentKeySchema,
  policyVersion: z.string().refine((value) => value.trim().length > 0),
}

export const consentSchema = z.strictObject({
  ...consentIdentity,
  enabled: z.boolean(),
  ...editableMetadata,
})

export const consentEventSchema = z.strictObject({
  id: uuidSchema,
  ...consentIdentity,
  previousValue: z.boolean(),
  newValue: z.boolean(),
  occurredAt: utcInstantSchema,
})

const appStateFields = {
  id: z.literal('app'),
  activeProfileId: uuidSchema.nullable(),
  onboardingVersion: positiveIntegerSchema,
  ...editableMetadata,
}

export const appStateSchema = z.discriminatedUnion('onboardingStatus', [
  z.strictObject({
    ...appStateFields,
    onboardingStatus: onboardingStatusSchema.exclude(['in_progress']),
    onboardingStep: z.null(),
  }),
  z.strictObject({
    ...appStateFields,
    onboardingStatus: onboardingStatusSchema.extract(['in_progress']),
    onboardingStep: z.literal([1, 2, 3, 4]),
  }),
])

export const initialAppState = {
  id: 'app', onboardingStatus: 'not_started', onboardingStep: null, activeProfileId: null,
} as const satisfies Pick<AppState, 'id' | 'onboardingStatus' | 'onboardingStep' | 'activeProfileId'>

export function initialConsents(profileId: string, policyVersion: string, at: string): Consent[] {
  return consentKeySchema.options.map((consentKey) => validate(consentSchema, {
    profileId, consentKey, policyVersion, enabled: false, createdAt: at, updatedAt: at, revision: 1,
  }))
}

export type AppState = z.infer<typeof appStateSchema>
export type Consent = z.infer<typeof consentSchema>
export type ConsentEvent = z.infer<typeof consentEventSchema>
