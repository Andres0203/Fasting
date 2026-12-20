import Dexie from 'dexie'
import { DomainError } from '../errors/domain-error'
import { consentKeySchema, type ConsentKey } from '../schemas/enums'
import { uuidSchema, validate } from '../schemas/primitives'

type Work<T> = () => Promise<T> | T
type Request = { name: string; mode: LockMode }

export function lockNames(namespace: string) {
  const prefix = 'ritmo:authority:v1:' + validate(uuidSchema, namespace).toLowerCase()
  const profile = (profileId: string) => prefix + ':profile:' + validate(uuidSchema, profileId).toLowerCase()
  return {
    infrastructure: prefix + ':infrastructure',
    profile,
    consent: (profileId: string, key: ConsentKey) =>
      prefix + ':consent:' + validate(uuidSchema, profileId).toLowerCase() + ':' + validate(consentKeySchema, key),
  }
}

/** Each instance admits one complete lock plan at a time. Callbacks receive no lock acquisition API. */
export function createExclusion(namespace: string, locks: LockManager | undefined = globalThis.navigator?.locks) {
  const names = lockNames(namespace)
  let busy = false

  async function run<T>(requests: Request[], work: Work<T>, signal?: AbortSignal) {
    if (Dexie.currentTransaction) throw new DomainError('TRANSACTION_FAILED')
    if (busy) throw new DomainError('CONFLICT')
    if (typeof locks?.request !== 'function') throw new DomainError('STORAGE_UNAVAILABLE')
    busy = true
    try {
      async function acquire(index: number): Promise<T> {
        if (index === requests.length) return Promise.resolve().then(work)
        signal?.throwIfAborted()
        const request = requests[index]
        return await locks!.request(request.name, { mode: request.mode, signal }, lock => {
          if (!lock || lock.name !== request.name || lock.mode !== request.mode) throw new DomainError('STORAGE_UNAVAILABLE')
          // Cancellation applies to the waiting levels. A granted plan retains its locks until work ends.
          return acquire(index + 1)
        })
      }
      return await acquire(0)
    } finally {
      busy = false
    }
  }

  const infrastructure = (mode: LockMode): Request => ({ name: names.infrastructure, mode })
  const profile = (id: string, mode: LockMode): Request => ({ name: names.profile(id), mode })

  return {
    migration: <T>(work: Work<T>, signal?: AbortSignal) => run([infrastructure('exclusive')], work, signal),
    profile: <T>(id: string, mode: LockMode, work: Work<T>, signal?: AbortSignal) =>
      run([infrastructure('shared'), profile(id, mode)], work, signal),
    consents: <T>(
      id: string, keys: readonly ConsentKey[], options: { profile?: true; mode: LockMode; signal?: AbortSignal }, work: Work<T>,
    ) => {
      if (keys.length === 0 || new Set(keys).size !== keys.length) throw new DomainError('VALIDATION_ERROR')
      const consentLocks = [...keys].sort().map(key => ({ name: names.consent(id, key), mode: options.mode }))
      const plan = [infrastructure('shared')]
      if (options.profile) plan.push(profile(id, 'exclusive'))
      return run([...plan, ...consentLocks], work, options.signal)
    },
  }
}
