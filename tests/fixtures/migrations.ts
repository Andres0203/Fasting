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
