import { openDatabase } from '../../data/databases/open'
import { DomainError } from '../../data/errors/domain-error'
import { storageError } from '../../data/errors/storage-error'
import { fastDraftSchema, fastSessionSchema, type FastDraft, type FastSession } from '../../data/schemas/fast-session'
import { nextRevision, validate } from '../../data/schemas/primitives'
import { emptyCount, merge } from '../backup/records'
import { timesProblem } from './timer'

// Isolated synthetic store. It is deliberately outside the approved ritmo-health
// contract and its experimental versions, like the profile preview databases.
export const fastingPreviewDatabase = {
  name: 'ritmo-preview-fasting',
  versions: [{ version: 1, stores: { sessions: 'id', drafts: 'id' } }],
}

export async function openFastingPreview(now: () => number = Date.now) {
  const { db, check, close } = await openDatabase(fastingPreviewDatabase, 1)
  const table = db.table<unknown, string>('sessions')
  const drafts = db.table<unknown, string>('drafts')
  const timestamp = () => new Date(now()).toISOString()

  async function read() {
    const rows = (await table.toArray()).map(row => validate(fastSessionSchema, row))
    const active = rows.filter(row => row.endedAt === null)
    if (active.length > 1) throw new DomainError('RECOVERY_REQUIRED')
    const history = rows.filter(row => row.endedAt !== null)
      .sort((a, b) => Date.parse(b.endedAt!) - Date.parse(a.endedAt!))
    const row = await drafts.get('editor')
    const draft = row === undefined ? null : validate(fastDraftSchema, row)
    return { active: active[0] ?? null, history, draft }
  }

  async function run<T>(mode: 'r' | 'rw', operation: () => Promise<T>) {
    try {
      check()
      return await db.transaction(mode, table, drafts, operation)
    } catch (error) {
      throw storageError(error, 'TRANSACTION_FAILED')
    }
  }

  /** A record, only if it is still the revision the screen was showing. */
  async function current(id: string, revision: number) {
    const state = await read()
    const rows = state.active ? [state.active, ...state.history] : state.history
    const row = rows.find(row => row.id === id)
    if (!row) throw new DomainError('CONFLICT')
    nextRevision(revision, row.revision)
    return { state, row, others: rows.filter(other => other.id !== id) }
  }

  async function ongoing(id: string, revision: number) {
    const found = await current(id, revision)
    if (found.row.endedAt !== null) throw new DomainError('CONFLICT')
    return found
  }

  async function update(row: FastSession, fields: Partial<Pick<FastSession, 'startedAt' | 'endedAt' | 'targetMinutes'>>) {
    const next = validate(fastSessionSchema, {
      ...row, ...fields, revision: nextRevision(row.revision, row.revision), updatedAt: timestamp(),
    })
    await table.put(next)
    return next
  }

  /** A change of times or a removal makes any correction of that record obsolete. */
  async function forgetDraft(sessionId: string) {
    const { draft } = await read()
    if (draft?.sessionId === sessionId) await drafts.delete('editor')
  }

  async function setTimes(row: FastSession, start: number, end: number | null, others: FastSession[]) {
    if (timesProblem(start, end, now(), others)) throw new DomainError('VALIDATION_ERROR')
    await update(row, {
      startedAt: new Date(start).toISOString(), endedAt: end === null ? null : new Date(end).toISOString(),
    })
    await forgetDraft(row.id)
  }

  return {
    close,
    read: () => run('r', read),
    start: (targetMinutes: number) => run('rw', async () => {
      if ((await read()).active) throw new DomainError('CONFLICT')
      const at = timestamp()
      await table.add(validate(fastSessionSchema, {
        id: crypto.randomUUID(), startedAt: at, endedAt: null, targetMinutes, revision: 1, createdAt: at, updatedAt: at,
      }))
    }),
    correctStart: (id: string, revision: number, start: number) => run('rw', async () => {
      const { row, others } = await ongoing(id, revision)
      await setTimes(row, start, null, others)
    }),
    setTarget: (id: string, revision: number, targetMinutes: number) => run('rw', async () => {
      const { row, state } = await ongoing(id, revision)
      const next = await update(row, { targetMinutes })
      // The duration is independent from the times being corrected, so that draft stays valid.
      if (state.draft?.sessionId === id && state.draft.revision === revision) {
        await drafts.put({ ...state.draft, revision: next.revision })
      }
    }),
    /** Finishes now, or at an earlier instant if finishing was forgotten. */
    finish: (id: string, revision: number, end = now()) => run('rw', async () => {
      const { row, others } = await ongoing(id, revision)
      await setTimes(row, Date.parse(row.startedAt), end, others)
    }),
    /** Undoes a finish: only the latest record, and only while nothing else is ongoing. */
    resume: (id: string, revision: number) => run('rw', async () => {
      const { row, state } = await current(id, revision)
      if (state.active || state.history[0]?.id !== id) throw new DomainError('CONFLICT')
      await update(row, { endedAt: null })
      await forgetDraft(id)
    }),
    /** Corrects a finished record. */
    correct: (id: string, revision: number, start: number, end: number) => run('rw', async () => {
      const { row, others } = await current(id, revision)
      if (row.endedAt === null) throw new DomainError('CONFLICT')
      await setTimes(row, start, end, others)
    }),
    /** Cancels an ongoing fast or deletes a finished one. */
    remove: (id: string, revision: number) => run('rw', async () => {
      await current(id, revision)
      await forgetDraft(id)
      await table.delete(id)
    }),
    /** Ignored if the record changed meanwhile: an obsolete correction is never stored. */
    saveDraft: (draft: Omit<FastDraft, 'id'>) => run('rw', async () => {
      const { active, history } = await read()
      const row = [active, ...history].find(row => row?.id === draft.sessionId)
      if (row?.revision !== draft.revision) return
      await drafts.put(validate(fastDraftSchema, { ...draft, id: 'editor' }))
    }),
    discardDraft: () => run('rw', () => drafts.delete('editor')),
    /** Records that would overlap another one, or be a second ongoing fast, are left out. */
    restore: (sessions: readonly FastSession[], replace: boolean, write: boolean) => run('rw', async () => {
      const state = await read()
      const rows = new Map([...(state.active ? [state.active] : []), ...state.history].map(row => [row.id, row]))
      const count = emptyCount()
      for (const session of sessions) {
        const change = merge(rows.get(session.id), session, replace)
        if (!('row' in change)) { count[change.result]++; continue }
        const { row } = change
        const others = [...rows.values()].filter(other => other.id !== row.id)
        const end = row.endedAt === null ? null : Date.parse(row.endedAt)
        if (timesProblem(Date.parse(row.startedAt), end, now(), others)
          || (end === null && others.some(other => other.endedAt === null))) { count.rejected++; continue }
        rows.set(row.id, row)
        count[change.result]++
        if (write) {
          await table.put(row)
          await forgetDraft(row.id)
        }
      }
      return count
    }),
  }
}

export type FastingPreview = Awaited<ReturnType<typeof openFastingPreview>>
export type FastingState = Awaited<ReturnType<FastingPreview['read']>>
