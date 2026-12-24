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
import type { ProfileData } from '../../data/schemas/backup'
import { emptyCount, sameContent } from '../backup/records'

// The single local profile. The database names and this id predate real use and are kept so
// nothing already saved on the device is lost.
const sampleId = '6bfad7ab-3f83-422b-a0f8-4dcbbcd55618'
const goalId = '0f0b6f3a-7a0e-4a0e-9d0a-2b7d6c1f4e11'
/** Name given by earlier versions to the untouched sample. */
export const sampleName = 'Perfil de ejemplo'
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
          id: sampleId, displayName: null, timezone: 'America/Bogota', birthDate: null,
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
        discard: session.discard,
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

    const goalRecord = () => optional(health.goals.get(goalId))

    /** Target weight in kg, or null. Stored as the contract's active fat-reduction goal. */
    async function goalKg() {
      const goal = await goalRecord()
      return goal?.status === 'active' ? goal.targetValue : null
    }

    async function setGoalKg(value: number | null) {
      const current = await goalRecord()
      if (value === null) {
        if (current) await health.goals.update(goalId, current.revision, { status: 'paused' })
        return
      }
      const fields = { status: 'active' as const, type: 'reduce_fat' as const, targetValue: value, targetUnit: 'kg' as const }
      if (current) await health.goals.update(goalId, current.revision, fields)
      else await health.goals.create({ id: goalId, profileId: sampleId, priority: 1, targetDate: null, ...fields })
    }

    async function exportData(): Promise<ProfileData> {
      return {
        profile: await profile(),
        fasting: await optional(health.fastingPreferences.get(sampleId)),
        goal: await goalRecord(),
        appearance: await optional(core.appearance.get(sampleId)),
        preferences: await optional(core.preferences.get(sampleId)),
        metrics: await core.metricVisibility.byProfile(sampleId),
      }
    }

    /** Same rules as the other records: nothing is deleted and local values win unless replacing. */
    async function restore(data: ProfileData, replace: boolean, write: boolean) {
      const local = await exportData()
      const count = emptyCount()
      const content = ({ id, profileId, metricKey, revision, createdAt, updatedAt, ...fields }: Record<string, unknown>) => fields
      async function apply<T extends { revision: number }>(existing: T | null | undefined, incoming: T | null,
        create: (fields: any) => Promise<unknown>, update: (revision: number, fields: any) => Promise<unknown>,
        keys: Record<string, string>, untouched = false) {
        if (incoming === null) return
        const fields = content(incoming as Record<string, unknown>)
        if (!existing) {
          count.added++
          if (write) await create({ ...keys, ...fields })
        } else if (sameContent(content(existing as Record<string, unknown>), fields)) count.same++
        else if (!replace && !untouched) count.kept++
        else {
          count.replaced++
          if (write) await update(existing.revision, fields)
        }
      }
      const rows = [data.profile, data.fasting, data.goal, data.appearance, data.preferences, ...data.metrics]
      if (rows.some(row => row && ('profileId' in row ? row.profileId !== sampleId : false))
        || (data.profile && data.profile.id !== sampleId) || (data.goal && data.goal.id !== goalId)) {
        count.rejected = rows.filter(row => row !== null).length
        return count
      }
      const here = local.profile
      // A profile just created and never filled in does not block restoring the real one.
      const blank = !!here && here.revision === 1 && [here.birthDate, here.ageYears, here.heightCm,
        here.activityLevel, here.sexForCalculations].every(value => value === null)
      await apply(here, data.profile, health.profiles.create, (revision, fields) => health.profiles.update(sampleId, revision, fields),
        { id: sampleId }, blank)
      await apply(local.fasting, data.fasting, health.fastingPreferences.create,
        (revision, fields) => health.fastingPreferences.update(sampleId, revision, fields), { profileId: sampleId })
      await apply(local.goal, data.goal, health.goals.create,
        (revision, fields) => health.goals.update(goalId, revision, fields), { id: goalId, profileId: sampleId })
      await apply(local.appearance, data.appearance, core.appearance.create,
        (revision, fields) => core.appearance.update(sampleId, revision, fields), { profileId: sampleId })
      await apply(local.preferences, data.preferences, core.preferences.create,
        (revision, fields) => core.preferences.update(sampleId, revision, fields), { profileId: sampleId })
      for (const metric of data.metrics) {
        await apply(local.metrics.find(row => row.metricKey === metric.metricKey), metric, core.metricVisibility.create,
          (revision, fields) => core.metricVisibility.update([sampleId, metric.metricKey], revision, fields),
          { profileId: sampleId, metricKey: metric.metricKey })
      }
      return count
    }

    return {
      profile, startSample, editor, goalKg, setGoalKg, exportData, restore,
      fasting: () => optional(health.fastingPreferences.get(sampleId)),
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
