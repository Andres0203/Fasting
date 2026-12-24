import { openDatabase } from '../../data/databases/open'
import { DomainError } from '../../data/errors/domain-error'
import { storageError } from '../../data/errors/storage-error'
import {
  journalDraftSchema, journalEntrySchema, journalSettingsSchema,
  type JournalDraft, type JournalEntry, type JournalInput, type JournalKind,
} from '../../data/schemas/journal'
import { nextRevision, validate } from '../../data/schemas/primitives'
import { emptyCount, merge } from '../backup/records'

// Isolated synthetic store, outside the approved databases and their experimental versions.
export const journalPreviewDatabase = {
  name: 'ritmo-preview-journal',
  versions: [{ version: 1, stores: { entries: 'id,kind', drafts: 'kind', settings: 'id' } }],
}

export type Editing = { id: string; revision: number } | null

export async function openJournalPreview(now: () => number = Date.now) {
  const { db, check, close } = await openDatabase(journalPreviewDatabase, 1)
  const entries = db.table<unknown, string>('entries')
  const drafts = db.table<unknown, string>('drafts')
  const settings = db.table<unknown, string>('settings')

  async function run<T>(mode: 'r' | 'rw', operation: () => Promise<T>) {
    try {
      check()
      return await db.transaction(mode, entries, drafts, settings, operation)
    } catch (error) {
      throw storageError(error, 'TRANSACTION_FAILED')
    }
  }

  async function current({ id, revision }: NonNullable<Editing>) {
    const row = await entries.get(id)
    if (row === undefined) throw new DomainError('CONFLICT')
    const entry = validate(journalEntrySchema, row)
    nextRevision(revision, entry.revision)
    return entry
  }

  return {
    close,
    /** Newest first. */
    read: () => run('r', async () => {
      const rows = (await entries.toArray()).map(row => validate(journalEntrySchema, row))
      const stored = await settings.get('settings')
      return {
        entries: rows.sort((a, b) => Date.parse(b.at) - Date.parse(a.at)),
        drafts: (await drafts.toArray()).map(row => validate(journalDraftSchema, row)),
        // undefined: nothing chosen, use the reference. null: the goal is turned off.
        hydrationGoalMl: stored === undefined ? undefined : validate(journalSettingsSchema, stored).hydrationGoalMl,
      }
    }),
    /** Creates or replaces a record and drops the draft of that form. A quick add keeps the draft. */
    save: (input: JournalInput, editing: Editing, keepDraft = false) => run('rw', async () => {
      if (Date.parse(input.at) > now()) throw new DomainError('VALIDATION_ERROR')
      const at = new Date(now()).toISOString()
      const previous = editing ? await current(editing) : null
      if (previous && previous.kind !== input.kind) throw new DomainError('CONFLICT')
      const entry: JournalEntry = validate(journalEntrySchema, {
        ...input,
        id: previous?.id ?? crypto.randomUUID(),
        revision: previous ? previous.revision + 1 : 1,
        createdAt: previous?.createdAt ?? at,
        updatedAt: at,
      })
      await entries.put(entry)
      if (!keepDraft) await drafts.delete(entry.kind)
    }),
    remove: (editing: NonNullable<Editing>) => run('rw', async () => {
      const entry = await current(editing)
      await entries.delete(entry.id)
      // Observations noted after a deleted meal stay, on their own.
      if (entry.kind === 'meal') {
        for (const row of (await entries.where('kind').equals('digestion').toArray()).map(row => validate(journalEntrySchema, row))) {
          if (row.kind === 'digestion' && row.mealId === entry.id) await entries.put({ ...row, mealId: null })
        }
      }
      const draft = await drafts.get(entry.kind)
      if (draft !== undefined && validate(journalDraftSchema, draft).entryId === entry.id) await drafts.delete(entry.kind)
    }),
    /** Ignored if the edited record changed meanwhile: an obsolete draft is never stored. */
    saveDraft: (draft: JournalDraft) => run('rw', async () => {
      if (draft.entryId !== null) {
        const row = await entries.get(draft.entryId)
        if (row === undefined || validate(journalEntrySchema, row).revision !== draft.revision) return
      }
      await drafts.put(validate(journalDraftSchema, draft))
    }),
    discardDraft: (kind: JournalKind) => run('rw', () => drafts.delete(kind)),
    setHydrationGoal: (hydrationGoalMl: number | null) => run('rw', async () => {
      await settings.put(validate(journalSettingsSchema, { id: 'settings', hydrationGoalMl }))
    }),
    useRecommendedGoal: () => run('rw', () => settings.delete('settings')),
    restore: (records: readonly JournalEntry[], goal: number | null | undefined, replace: boolean, write: boolean) =>
      run('rw', async () => {
        const count = emptyCount()
        for (const record of records) {
          const stored = await entries.get(record.id)
          const change = merge(stored === undefined ? undefined : validate(journalEntrySchema, stored), record, replace)
          count[change.result]++
          if (write && 'row' in change) await entries.put(change.row)
        }
        // A goal chosen on this device is only replaced on request.
        if (write && goal !== undefined && (replace || await settings.get('settings') === undefined)) {
          await settings.put(validate(journalSettingsSchema, { id: 'settings', hydrationGoalMl: goal }))
        }
        return count
      }),
  }
}

export type JournalPreview = Awaited<ReturnType<typeof openJournalPreview>>
export type JournalData = Awaited<ReturnType<JournalPreview['read']>>
