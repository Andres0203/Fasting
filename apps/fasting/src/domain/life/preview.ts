import { openDatabase } from '../../data/databases/open'
import { storageError } from '../../data/errors/storage-error'
import { defaultSettings, lifeRecordSchema, lifeSettingsId, type LifeOf, type LifeRecord, type SettingsFields } from '../../data/schemas/life'
import { validate } from '../../data/schemas/primitives'
import { emptyCount, merge } from '../backup/records'

export const lifePreviewDatabase = {
  name: 'ritmo-preview-life',
  versions: [{ version: 1, stores: { records: 'id' } }],
}

export async function openLifePreview(now: () => number = Date.now) {
  const { db, check, close } = await openDatabase(lifePreviewDatabase, 1)
  const table = db.table<unknown, string>('records')

  async function run<T>(mode: 'r' | 'rw', operation: () => Promise<T>) {
    try {
      check()
      return await db.transaction(mode, table, operation)
    } catch (error) {
      throw storageError(error, 'TRANSACTION_FAILED')
    }
  }

  const all = async () => (await table.toArray()).map(row => validate(lifeRecordSchema, row))
  type Content = LifeRecord extends infer T ? T extends LifeRecord ? Omit<T, 'id' | 'revision' | 'createdAt' | 'updatedAt'> : never : never

  async function write(input: Content, previous: LifeRecord | undefined) {
    const at = new Date(now()).toISOString()
    await table.put(validate(lifeRecordSchema, {
      ...input,
      id: previous?.id ?? (input.kind === 'settings' ? lifeSettingsId : crypto.randomUUID()),
      revision: previous ? previous.revision + 1 : 1,
      createdAt: previous?.createdAt ?? at,
      updatedAt: at,
    }))
  }

  async function settings(changes: Partial<SettingsFields>) {
    const previous = (await all()).find((row): row is LifeOf<'settings'> => row.kind === 'settings')
    const { id: _id, revision: _revision, createdAt: _created, updatedAt: _updated, kind: _kind, ...saved } = previous ?? {} as LifeOf<'settings'>
    await write({ ...defaultSettings, ...saved, ...changes, kind: 'settings' }, previous)
  }

  return {
    close,
    read: () => run('r', all),
    settings: (changes: Partial<SettingsFields>) => run('rw', () => settings(changes)),
    /** `null` removes the pause of that day. */
    pause: (date: string, reason: LifeOf<'pause'>['reason'] | null) => run('rw', async () => {
      const previous = (await all()).find(row => row.kind === 'pause' && row.date === date)
      if (reason) await write({ kind: 'pause', date, reason }, previous)
      else if (previous) await table.delete(previous.id)
    }),
    reflect: (week: string, wentWell: string, next: string) => run('rw', async () => {
      const previous = (await all()).find(row => row.kind === 'reflection' && row.week === week)
      await write({ kind: 'reflection', week, wentWell: wentWell.slice(0, 600), next: next.slice(0, 600) }, previous)
    }),
    quiet: (topic: string, date: string) => run('rw', async () => {
      const previous = (await all()).find(row => row.kind === 'quiet' && row.topic === topic)
      await write({ kind: 'quiet', topic, date }, previous)
    }),
    unlock: (keys: readonly string[]) => run('rw', async () => {
      const known = new Set((await all()).flatMap(row => row.kind === 'unlock' ? [row.key] : []))
      for (const key of keys) if (!known.has(key)) await write({ kind: 'unlock', key }, undefined)
    }),
    /** Starts the game again. Meals and every other record stay untouched. */
    restart: () => run('rw', async () => {
      for (const row of await all()) if (row.kind !== 'settings') await table.delete(row.id)
      await settings({ since: new Date(now()).toISOString(), accessory: 'none' })
    }),
    restore: (records: readonly LifeRecord[], replace: boolean, apply: boolean) => run('rw', async () => {
      const count = emptyCount()
      for (const record of records) {
        const stored = await table.get(record.id)
        const change = merge(stored === undefined ? undefined : validate(lifeRecordSchema, stored), record, replace)
        count[change.result]++
        if (apply && 'row' in change) await table.put(change.row)
      }
      return count
    }),
  }
}

export type LifePreview = Awaited<ReturnType<typeof openLifePreview>>
