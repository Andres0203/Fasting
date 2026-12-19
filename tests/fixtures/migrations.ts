import type { DatabaseDefinition } from '../../apps/fasting/src/data/migrations/schema'

export { openCore, openHealth, openKitchen } from '../../apps/fasting/src/data/databases/local'
export { openDatabase } from '../../apps/fasting/src/data/databases/open'
export { migrateDatabase } from '../../apps/fasting/src/data/migrations/migrate'

export const originalRow = { id: 'fixture', label: 'synthetic' }

export function migrationFixture(name: string, failure?: 'UnknownError' | 'QuotaExceededError' | 'abort'): DatabaseDefinition {
  return {
    name,
    versions: [
      { version: 1, stores: { entries: 'id' } },
      {
        version: 2,
        stores: { entries: 'id,label', history: 'id' },
        *transform(tx) {
          const entries = tx.objectStore('entries')
          const row = yield entries.get(originalRow.id)
          yield entries.put({ ...(row as typeof originalRow), stage: 2 })
          yield tx.objectStore('history').add({ id: 'v2' })
        },
      },
      {
        version: 3,
        stores: { entries: 'id,label,stage', history: 'id' },
        *transform(tx) {
          const entries = tx.objectStore('entries')
          const row = (yield entries.get(originalRow.id)) as typeof originalRow & { stage: number }
          if (row.stage !== 2) throw new Error('Missing intermediate migration')
          yield entries.put({ ...row, stage: 3 })
          yield tx.objectStore('history').add({ id: 'v3' })
          if (failure === 'abort') {
            tx.abort()
            return
          }
          if (failure) throw new DOMException('synthetic migration detail', failure)
        },
      },
    ],
  }
}

export { definitions } from '../../apps/fasting/src/data/databases/definitions'
export { migrateHealth, migrateKitchen } from '../../apps/fasting/src/data/migrations/production'

const draftId = '22222222-2222-4222-8222-222222222222'
const profileId = '11111111-1111-4111-8111-111111111111'
export const syntheticMetadata = { createdAt: '2026-12-18T08:00:00.000Z', updatedAt: '2026-12-18T08:00:00.000Z', revision: 1 }
export const migrationRecords = {
  profile: {
    id: profileId, displayName: 'Sintético', birthDate: null, ageYears: null, ageRecordedAt: null,
    sexForCalculations: null, heightCm: null, activityLevel: null, timezone: 'UTC', ...syntheticMetadata,
  },
  dietary: {
    profileId, dietType: null, customDietDescription: null, preferredFoods: null, dislikedFoods: [],
    excludedFoods: [], allergies: null, intolerances: null, carbohydratePreference: null,
    cookingPreference: null, budgetPreference: null, maxPreparationMinutes: null, ...syntheticMetadata,
  },
  healthDraft: {
    id: draftId, profileId, formKey: 'personal_profile', schemaVersion: 1,
    baseRevisions: { profile: 1 }, payload: { displayName: 'Borrador' }, ...syntheticMetadata,
  },
  kitchenDraft: {
    id: draftId, profileId, formKey: 'dietary_preferences', schemaVersion: 1,
    baseRevisions: { profile: 1, record: 1 }, payload: { excludedFoods: [] }, ...syntheticMetadata,
  },
}
