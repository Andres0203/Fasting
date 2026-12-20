import { definitions, supportedVersions } from '../../data/databases/definitions'
import { openDatabase } from '../../data/databases/open'
import { DomainError } from '../../data/errors/domain-error'
import { storageError } from '../../data/errors/storage-error'
import { draftRepository } from '../../data/repositories/drafts'
import { coreRepositories, healthRepositories } from '../../data/repositories/entities'
import { healthDraftSchema, healthFormKeys, type DraftFor, type DraftInput } from '../../data/schemas/drafts'
import { fastingPreferenceSchema, type FastingPreference } from '../../data/schemas/fasting'
import type { Profile } from '../../data/schemas/health'
import { type MetricKey } from '../../data/schemas/enums'
import { initialAppearance, initialStreakVisibility, type AppearancePreference } from '../../data/schemas/preferences'
import { validate } from '../../data/schemas/primitives'
import { checkDraftBase } from '../drafts/recovery'
import { openDraftSession } from '../drafts/session'

const sampleId = '6bfad7ab-3f83-422b-a0f8-4dcbbcd55618'
type Key = 'personal_profile' | 'fasting_preferences'
type Payload<K extends Key> = {
  personal_profile: DraftFor<'personal_profile'>['payload']
  fasting_preferences: DraftFor<'fasting_preferences'>['payload']
}[K]
type Appearance = Pick<AppearancePreference, 'theme' | 'motion' | 'transparency'>
export type PreviewEditor<K extends Key> = {
  profile: Profile
  fasting: FastingPreference | null
  recovered: Payload<K> | null
  conflict: boolean
  bindBackground(document: Document): () => void
  edit(payload: Payload<K>): void
  discard(): Promise<void>
  save(): Promise<void>
}

async function optional<T>(read: Promise<T>): Promise<T | null> {
  try {
    return await read
  } catch (error) {
    if (error instanceof DomainError && error.code === 'NOT_FOUND') return null
    throw error
  }
}

export async function openProfilePreview() {
  const healthConnection = await openDatabase({ ...definitions.health, name: 'ritmo-preview-profile-health' }, supportedVersions.health)
  try {
    const coreConnection = await openDatabase({ ...definitions.core, name: 'ritmo-preview-profile-core' }, supportedVersions.core)
    const health = healthRepositories(healthConnection.db, {}, healthConnection.check)
    const core = coreRepositories(coreConnection.db, {}, coreConnection.check)
    const drafts = draftRepository(healthConnection.db, {}, healthConnection.check, healthDraftSchema, healthFormKeys)

    async function profile() {
      return optional(health.profiles.get(sampleId))
    }

    async function startSample() {
      const existing = await profile()
      if (existing) return existing
      try {
        return await health.profiles.create({
          id: sampleId, displayName: 'Perfil de ejemplo', timezone: 'America/Bogota', birthDate: null,
          ageYears: null, ageRecordedAt: null, heightCm: null, activityLevel: null, sexForCalculations: null,
        })
      } catch (error) {
        if (error instanceof DomainError && error.code === 'CONFLICT') return health.profiles.get(sampleId)
        throw error
      }
    }

    async function editor<K extends Key>(key: K): Promise<PreviewEditor<K>> {
      const baseProfile = await health.profiles.get(sampleId)
      const baseFasting = key === 'fasting_preferences' ? await optional(health.fastingPreferences.get(sampleId)) : null
      const readers = { health, core }
      const session = await openDraftSession<Key>(drafts, readers, sampleId, key)
      const saved = session.snapshot().persisted
      if (saved && saved.formKey !== key) throw new DomainError('RECOVERY_REQUIRED')
      // This editor never consumes a draft that carries a separate measurement.
      if (saved?.formKey === 'personal_profile' && saved.payload.initialMeasurement) {
        throw new DomainError('RECOVERY_REQUIRED')
      }
      const id = saved?.id ?? crypto.randomUUID()
      const baseRevisions = saved?.baseRevisions ?? (key === 'personal_profile'
        ? { profile: baseProfile.revision }
        : { profile: baseProfile.revision, record: baseFasting?.revision ?? null })

      return {
        profile: baseProfile,
        fasting: baseFasting,
        recovered: (saved?.payload as Payload<K> | undefined) ?? null,
        conflict: session.snapshot().status === 'conflict',
        bindBackground: session.bindBackgroundFlush,
        edit(payload: Payload<K>) {
          session.edit({ profileId: sampleId, formKey: key, id, baseRevisions, payload } as DraftInput<Key>)
        },
        async discard() {
          const latest = await session.stopPending()
          if (latest) await drafts.discard(sampleId, key, latest)
        },
        async save() {
          await session.flush()
          const draft = session.snapshot().persisted
          if (!draft) return
          healthConnection.check()
          try {
            const tables = key === 'personal_profile' ? ['profiles', 'drafts'] : ['profiles', 'fastingPreferences', 'drafts']
            await healthConnection.db.transaction('rw', tables, async () => {
              // Check the draft's original bases inside the same transaction as the write and discard.
              await checkDraftBase(draft, readers)
              if (draft.formKey === 'personal_profile') {
                await health.profiles.update(sampleId, draft.baseRevisions.profile!, draft.payload)
              } else if (draft.formKey === 'fasting_preferences') {
                const record = validate(fastingPreferenceSchema, {
                  ...draft.payload, profileId: sampleId, revision: 1,
                  createdAt: draft.createdAt, updatedAt: draft.updatedAt,
                })
                const { profileId, revision: _revision, createdAt: _created, updatedAt: _updated, ...fields } = record
                const expected = draft.baseRevisions.record
                if (expected === null) await health.fastingPreferences.create({ profileId, ...fields })
                else await health.fastingPreferences.update(profileId, expected, fields)
              }
              await drafts.discard(sampleId, key, draft)
            })
          } catch (error) {
            throw storageError(error, 'TRANSACTION_FAILED')
          }
        },
      }
    }

    return {
      profile, startSample, editor,
      close() { healthConnection.close(); coreConnection.close() },
      appearance: () => optional(core.appearance.get(sampleId)),
      saveAppearance: (value: Appearance, revision: number | null) =>
        revision === null ? core.appearance.create({ profileId: sampleId, ...value }) : core.appearance.update(sampleId, revision, value),
      metrics: async () => ({
        general: await optional(core.preferences.get(sampleId)),
        individual: await core.metricVisibility.byProfile(sampleId),
      }),
      setMetricsHidden: (metricsHidden: boolean, revision: number | null) =>
        revision === null ? core.preferences.create({
          profileId: sampleId, metricsHidden, routineType: null, usualSleepTime: null, usualWakeTime: null, usualMealCount: null,
        }) : core.preferences.update(sampleId, revision, { metricsHidden }),
      setMetric: (metricKey: MetricKey, visible: boolean, revision: number | null) =>
        revision === null ? core.metricVisibility.create({ profileId: sampleId, metricKey, visible })
          : core.metricVisibility.update([sampleId, metricKey], revision, { visible }),
    }
  } catch (error) {
    healthConnection.close()
    throw error
  }
}

export type ProfilePreview = Awaited<ReturnType<typeof openProfilePreview>>
export const defaultAppearance: Appearance = initialAppearance
export const defaultFasting = { mode: 'disabled', fastingMinutes: null, usualStartTime: null } as const
export const defaultMetricVisible = (key: MetricKey) => key !== initialStreakVisibility.metricKey
