import { openDatabase } from '../../data/databases/open'
import { DomainError } from '../../data/errors/domain-error'
import { storageError } from '../../data/errors/storage-error'
import { kitchenRecordSchema, learningId, tastesId, type KitchenInput, type KitchenRecord, type LearningArea, type Subject } from '../../data/schemas/kitchen'
import { nextRevision, validate } from '../../data/schemas/primitives'
import { emptyCount, merge } from '../backup/records'
import { plain } from '../journal/known-meals'
import { learningState } from '../learning/areas'

// Its own store, so the records already on the device are not migrated.
export const kitchenPreviewDatabase = {
  name: 'ritmo-preview-kitchen',
  versions: [{ version: 1, stores: { records: 'id' } }],
}

export type Editing = { id: string; revision: number }

export async function openKitchenPreview(now: () => number = Date.now) {
  const { db, check, close } = await openDatabase(kitchenPreviewDatabase, 1)
  const table = db.table<unknown, string>('records')

  async function run<T>(mode: 'r' | 'rw', operation: () => Promise<T>) {
    try {
      check()
      return await db.transaction(mode, table, operation)
    } catch (error) {
      throw storageError(error, 'TRANSACTION_FAILED')
    }
  }

  const all = async () => (await table.toArray()).map(row => validate(kitchenRecordSchema, row))

  async function current({ id, revision }: Editing) {
    const row = await table.get(id)
    if (row === undefined) throw new DomainError('CONFLICT')
    const record = validate(kitchenRecordSchema, row)
    nextRevision(revision, record.revision)
    return record
  }

  async function write(input: KitchenInput, previous: KitchenRecord | null) {
    if (previous && previous.kind !== input.kind) throw new DomainError('CONFLICT')
    const at = new Date(now()).toISOString()
    await table.put(validate(kitchenRecordSchema, {
      ...input,
      id: previous?.id
        ?? (input.kind === 'tastes' ? tastesId : input.kind === 'learning' ? learningId : crypto.randomUUID()),
      revision: previous ? previous.revision + 1 : 1,
      createdAt: previous?.createdAt ?? at,
      updatedAt: at,
    }))
  }

  return {
    close,
    /** Oldest first, the order in which things were written down. */
    read: () => run('r', async () => (await all()).sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))),
    save: (input: KitchenInput, editing: Editing | null = null) => run('rw', async () => {
      await write(input, editing ? await current(editing) : null)
    }),
    /** Several new records at once. */
    add: (inputs: readonly KitchenInput[]) => run('rw', async () => {
      for (const input of inputs) await write(input, null)
    }),
    saveTastes: (input: Extract<KitchenInput, { kind: 'tastes' }>) => run('rw', async () => {
      const row = await table.get(tastesId)
      await write(input, row === undefined ? null : validate(kitchenRecordSchema, row))
    }),
    /** The general switch, or one area of it; the rest stays as it was. */
    setLearning: (enabled: boolean, area?: LearningArea) => run('rw', async () => {
      const row = await table.get(learningId)
      const previous = row === undefined ? null : validate(kitchenRecordSchema, row)
      const before = learningState(previous ? [previous] : [])
      const off = area ? before.off.filter(value => value !== area).concat(enabled ? [] : [area]) : before.off
      await write({ kind: 'learning', enabled: area ? before.enabled : enabled, off }, previous)
    }),
    /** One answer per thing: a new one replaces the previous. */
    answer: (subject: Subject, name: string, answer: 'confirmed' | 'rejected') => run('rw', async () => {
      const previous = (await all()).find(row => row.kind === 'verdict' && row.subject === subject && plain(row.name) === plain(name))
      await write({ kind: 'verdict', subject, name: name.slice(0, 120), answer }, previous ?? null)
    }),
    /** What was bought goes to the pantry and leaves the list. */
    store: () => run('rw', async () => {
      for (const row of await all()) {
        if (row.kind !== 'shopping' || !row.done) continue
        await write({ kind: 'pantry', name: row.name, quantity: row.quantity, place: 'pantry' }, null)
        await table.delete(row.id)
      }
    }),
    remove: (editing: Editing) => run('rw', async () => {
      await table.delete((await current(editing)).id)
    }),
    restore: (records: readonly KitchenRecord[], replace: boolean, write: boolean) => run('rw', async () => {
      const count = emptyCount()
      for (const record of records) {
        const stored = await table.get(record.id)
        const change = merge(stored === undefined ? undefined : validate(kitchenRecordSchema, stored), record, replace)
        count[change.result]++
        if (write && 'row' in change) await table.put(change.row)
      }
      return count
    }),
  }
}

export type KitchenPreview = Awaited<ReturnType<typeof openKitchenPreview>>
