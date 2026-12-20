import type { openCore, openHealth, openKitchen } from '../../data/databases/local'
import { DomainError } from '../../data/errors/domain-error'
import { baseReferences } from '../../data/repositories/drafts'
import type { Draft, DraftInput } from '../../data/schemas/drafts'

type Core = Awaited<ReturnType<typeof openCore>>
type Health = Awaited<ReturnType<typeof openHealth>>
type Kitchen = Awaited<ReturnType<typeof openKitchen>>

export interface DraftReaders {
  core: Pick<Core, 'preferences'>
  health: Pick<Health, 'profiles' | 'goals' | 'measurements' | 'fastingPreferences' | 'healthProfiles'>
  kitchen?: Pick<Kitchen, 'dietaryPreferences'>
}

async function storedRevision(read: () => Promise<{ revision: number; profileId?: string }>, profileId: string) {
  try {
    const record = await read()
    if (record.profileId !== undefined && record.profileId !== profileId) throw new DomainError('CONFLICT')
    return record.revision
  } catch (error) {
    if (error instanceof DomainError && error.code === 'NOT_FOUND') return null
    throw error
  }
}

export async function checkDraftBase(draft: Draft | DraftInput, { core, health, kitchen }: DraftReaders) {
  const readers = {
    profile: health.profiles.get,
    goal: health.goals.get,
    measurement: health.measurements.get,
    fasting: health.fastingPreferences.get,
    health: health.healthProfiles.get,
    routine: core.preferences.get,
    dietary: kitchen?.dietaryPreferences.get,
  }
  for (const { kind, id, revision } of baseReferences(draft)) {
    const read = readers[kind]
    if (!read) throw new DomainError('STORAGE_UNAVAILABLE')
    if (await storedRevision(() => read(id), draft.profileId) !== revision) {
      throw new DomainError('CONFLICT')
    }
  }
}

export async function onboardingCandidates(
  health: Pick<Health, 'drafts' | 'profiles'>, kitchen: Pick<Kitchen, 'drafts'>,
) {
  const [healthIds, kitchenIds] = await Promise.all([
    health.drafts.onboardingProfileIds(), kitchen.drafts.onboardingProfileIds(),
  ])
  const ids: string[] = []
  for (const id of new Set([...healthIds, ...kitchenIds])) {
    if (await storedRevision(() => health.profiles.get(id), id) === null) ids.push(id)
  }
  return ids
}
