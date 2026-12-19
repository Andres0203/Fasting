import { DomainError } from '../../errors/domain-error'
import { appStateSchema, validate } from '../../schemas'
import { canonicalInstant } from '../../schemas/operations/common'
import { canonicalJson } from '../canonical'

export function comparableAppState(input: unknown) {
  const record = validate(appStateSchema, input)
  return { ...record, createdAt: canonicalInstant(record.createdAt), updatedAt: canonicalInstant(record.updatedAt) }
}

// A pure guard. Its explicit step is the requested persisted destination,
// never a step inferred from a change set or from the fields present in it.
export function validateAppStateTransition(
  previous: unknown, proposed: unknown, targetStep: 1 | 2 | 3 | 4 | null,
): 'transition' | 'recognition' {
  if (previous == null) throw new DomainError('NOT_FOUND')
  const current = comparableAppState(previous)
  const next = comparableAppState(proposed)
  if (next.onboardingStep !== targetStep || current.activeProfileId !== next.activeProfileId
    || current.onboardingVersion !== next.onboardingVersion || current.createdAt !== next.createdAt) {
    throw new DomainError('CONFLICT')
  }
  if (current.onboardingStatus === 'completed' && next.onboardingStatus === 'completed'
    && canonicalJson(current) === canonicalJson(next)) return 'recognition'
  if (next.onboardingStatus !== 'in_progress' || current.onboardingStatus === 'completed'
    || next.activeProfileId === null || next.revision !== current.revision + 1) throw new DomainError('CONFLICT')
  if (current.onboardingStep === null ? next.onboardingStep !== 1
    : next.onboardingStep > current.onboardingStep + 1) throw new DomainError('CONFLICT')
  return 'transition'
}
