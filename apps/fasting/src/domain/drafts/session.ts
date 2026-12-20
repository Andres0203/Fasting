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
    stopTimer()
    if (active) await active
    if (status === 'conflict') throw new DomainError('CONFLICT')
    while (pending) {
      stopTimer()
      await saveOnce(pending)
    }
  }

  return {
    snapshot: () => structuredClone({ status, errorCode, persisted, pending }),
    hasChanges: () => pending !== null,
    edit(input: DraftInput<K>) {
      const currentId = persisted?.id ?? pending?.id
      if (input.profileId !== profileId || input.formKey !== formKey || (currentId && input.id !== currentId)) {
        throw new DomainError('VALIDATION_ERROR')
      }
      try {
        pending = structuredClone(input)
      } catch {
        throw new DomainError('VALIDATION_ERROR')
      }
      stopTimer()
      if (status === 'conflict') return
      if (!active) status = 'pending'
      const scheduled = pending
      timer = setTimeout(() => {
        timer = undefined
        const prior = active ?? Promise.resolve()
        void prior.then(() => {
          if (pending === scheduled) return saveOnce(scheduled)
        }).catch(() => { /* Failure stays available in the session snapshot. */ })
      }, draftDebounceMs)
    },
    flush,
    async stopPending() {
      stopTimer()
      pending = null
      // A write already admitted by the repository must finish before a discard CAS.
      await active?.catch(() => {})
      return persisted
    },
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
