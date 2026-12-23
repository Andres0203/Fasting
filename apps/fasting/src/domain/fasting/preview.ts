import { openDatabase } from '../../data/databases/open'
import { DomainError } from '../../data/errors/domain-error'
import { storageError } from '../../data/errors/storage-error'
import { fastSessionSchema, type FastSession } from '../../data/schemas/fast-session'
import { nextRevision, validate } from '../../data/schemas/primitives'
import { startProblem } from './timer'

// Isolated synthetic store. It is deliberately outside the approved ritmo-health
// contract and its experimental versions, like the profile preview databases.
export const fastingPreviewDatabase = {
  name: 'ritmo-preview-fasting',
  versions: [{ version: 1, stores: { sessions: 'id' } }],
}

export async function openFastingPreview(now: () => number = Date.now) {
  const { db, check, close } = await openDatabase(fastingPreviewDatabase, 1)
  const table = db.table<unknown, string>('sessions')
  const timestamp = () => new Date(now()).toISOString()

  async function read() {
    const rows = (await table.toArray()).map(row => validate(fastSessionSchema, row))
    const active = rows.filter(row => row.endedAt === null)
    if (active.length > 1) throw new DomainError('RECOVERY_REQUIRED')
    const history = rows.filter(row => row.endedAt !== null)
      .sort((a, b) => Date.parse(b.endedAt!) - Date.parse(a.endedAt!))
    return { active: active[0] ?? null, history }
  }

  async function run<T>(mode: 'r' | 'rw', operation: () => Promise<T>) {
    try {
      check()
      return await db.transaction(mode, table, operation)
    } catch (error) {
      throw storageError(error, 'TRANSACTION_FAILED')
    }
  }

  /** The ongoing fast, only if it is still the revision the screen was showing. */
  async function current(id: string, revision: number) {
    const state = await read()
    if (state.active?.id !== id) throw new DomainError('CONFLICT')
    nextRevision(revision, state.active.revision)
    return { ...state, active: state.active }
  }

  async function update(row: FastSession, fields: Partial<Pick<FastSession, 'startedAt' | 'endedAt' | 'targetMinutes'>>) {
    const next = validate(fastSessionSchema, {
      ...row, ...fields, revision: nextRevision(row.revision, row.revision), updatedAt: timestamp(),
    })
    await table.put(next)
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
      const { active, history } = await current(id, revision)
      if (startProblem(start, now(), history[0]?.endedAt ?? null)) throw new DomainError('VALIDATION_ERROR')
      await update(active, { startedAt: new Date(start).toISOString() })
    }),
    setTarget: (id: string, revision: number, targetMinutes: number) => run('rw', async () => {
      await update((await current(id, revision)).active, { targetMinutes })
    }),
    finish: (id: string, revision: number) => run('rw', async () => {
      await update((await current(id, revision)).active, { endedAt: timestamp() })
    }),
    /** Cancelling discards the ongoing fast; it never appears in the history. */
    cancel: (id: string, revision: number) => run('rw', async () => {
      await current(id, revision)
      await table.delete(id)
    }),
  }
}

export type FastingPreview = Awaited<ReturnType<typeof openFastingPreview>>
export type FastingState = Awaited<ReturnType<FastingPreview['read']>>
