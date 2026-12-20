import { DomainError, type ErrorCode } from '../../data/errors/domain-error'
import { storageError } from '../../data/errors/storage-error'
import type { DraftSessionRepository } from '../../data/repositories/drafts'
import {
  decodeDraft, healthDraftSchema, kitchenDraftSchema, type Draft, type DraftFormKey, type DraftInput,
} from '../../data/schemas/drafts'
import { checkDraftBase, type DraftReaders } from './recovery'

type Status = 'pending' | 'saving' | 'saved' | 'error' | 'recovered' | 'conflict'
export const draftDebounceMs = 750

export async function openDraftSession<K extends DraftFormKey>(
  repository: DraftSessionRepository<K>, readers: DraftReaders, profileId: string, formKey: K,
) {
  let persisted = await repository.get(profileId, formKey)
  let status: Status = persisted ? 'recovered' : 'saved'
  let errorCode: ErrorCode | null = null
  try {
    if (persisted) await checkDraftBase(persisted, readers)
  } catch (error) {
    const failure = storageError(error, 'TRANSACTION_FAILED')
    if (failure.code !== 'CONFLICT') throw failure
    errorCode = failure.code
    status = 'conflict'
  }

  let pending: DraftInput<K> | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  let active: Promise<void> | undefined
  let discarding: Promise<void> | undefined

  function stopTimer() {
    clearTimeout(timer)
    timer = undefined
  }

  async function save(input: DraftInput<K>) {
    status = 'saving'
    errorCode = null
    try {
      const at = new Date().toISOString()
      const raw = { ...input, schemaVersion: 1, revision: 1, createdAt: at, updatedAt: at }
      const draft: Draft = input.formKey === 'dietary_preferences'
        ? decodeDraft(kitchenDraftSchema, raw)
        : decodeDraft(healthDraftSchema, raw)
      await checkDraftBase(draft, readers)
      persisted = persisted ? await repository.update(persisted, input) : await repository.create(input)
      if (pending === input) pending = null
      status = pending ? 'pending' : 'saved'
    } catch (error) {
      const failure = storageError(error, 'TRANSACTION_FAILED')
      errorCode = failure.code
      status = failure.code === 'CONFLICT' ? 'conflict' : 'error'
      throw failure
    }
  }

  function saveOnce(input: DraftInput<K>) {
    if (active) return active
    if (status === 'conflict') return Promise.reject(new DomainError('CONFLICT'))
    active = save(input).finally(() => { active = undefined })
    return active
  }

  async function flush() {
    if (discarding) return discarding
    stopTimer()
    if (active) await active
    for (;;) {
      if (discarding) return discarding
      if (status === 'conflict') throw new DomainError('CONFLICT')
      if (!pending) return
      stopTimer()
      await saveOnce(pending)
    }
  }

  function scheduleSave() {
    stopTimer()
    if (!pending || status === 'conflict') return
    const scheduled = pending
    timer = setTimeout(() => {
      timer = undefined
      const prior = active ?? Promise.resolve()
      void prior.then(() => {
        if (!discarding && pending === scheduled) return saveOnce(scheduled)
      }).catch(() => { /* Failure stays available in the session snapshot. */ })
    }, draftDebounceMs)
  }

  function discard() {
    if (discarding) return discarding
    stopTimer()
    discarding = (async () => {
      // A write already admitted by the repository must finish before the discard CAS.
      await active?.catch(() => {})
      if (persisted) await repository.discard(profileId, formKey, persisted)
      persisted = null
      pending = null
      status = 'saved'
      errorCode = null
    })().catch(error => {
      const failure = storageError(error, 'TRANSACTION_FAILED')
      errorCode = failure.code
      status = failure.code === 'CONFLICT' ? 'conflict' : 'error'
      scheduleSave()
      throw failure
    }).finally(() => { discarding = undefined })
    return discarding
  }

  return {
    snapshot: () => structuredClone({ status, errorCode, persisted, pending }),
    hasChanges: () => pending !== null,
    edit(input: DraftInput<K>) {
      if (discarding) throw new DomainError('CONFLICT')
      const currentId = persisted?.id ?? pending?.id
      if (input.profileId !== profileId || input.formKey !== formKey || (currentId && input.id !== currentId)) {
        throw new DomainError('VALIDATION_ERROR')
      }
      try {
        pending = structuredClone(input)
      } catch {
        throw new DomainError('VALIDATION_ERROR')
      }
      if (!active && status !== 'conflict') status = 'pending'
      scheduleSave()
    },
    flush,
    discard,
    beforeNavigation: flush,
    bindBackgroundFlush(document: Pick<Document, 'addEventListener' | 'removeEventListener' | 'visibilityState'>) {
      const onVisibility = () => {
        if (document.visibilityState === 'hidden') void flush().catch(() => { /* Pending content remains in memory. */ })
      }
      document.addEventListener('visibilitychange', onVisibility)
      return () => document.removeEventListener('visibilitychange', onVisibility)
    },
  }
}
