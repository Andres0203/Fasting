import { z } from 'zod'
import { DomainError, errorCodes, type ErrorCode } from '../errors/domain-error'
import { storageError } from '../errors/storage-error'
import type { IndexedDBOptions } from '../databases/open'
import { uuidSchema, validate } from '../schemas/primitives'
import type { Operation } from '../schemas/operations/operation'
import { withCompatibleSyntheticDatabases } from './compatibility'
import { createExclusion } from './locks'
import { executionMetadata, renewalIntervalMs, type ExecutionTarget } from './metadata'

declare const authorityBrand: unique symbol
export type SyntheticAuthority = { readonly [authorityBrand]: true }
type Metadata = ReturnType<typeof executionMetadata>
type Timeout = ReturnType<typeof setTimeout>
type Scope = {
  target: ExecutionTarget
  owner: { ownerId: string; fencingToken: number }
  expected: Operation
  metadata: Metadata
  accepting: boolean
  failed?: DomainError
  queue: Promise<void>
  effect?: Promise<void>
  timer?: Timeout
}

const targetSchema = z.strictObject({ operationId: uuidSchema, profileId: uuidSchema })
const progressSchema = z.strictObject({ lastErrorCode: z.enum(errorCodes).nullable() })

/** Synthetic test authority. This module supplies no product execution entry point or database handle. */
export function createSyntheticAuthority(namespace: string, options: IndexedDBOptions & { now?: () => number } = {}) {
  const ownerId = crypto.randomUUID()
  const exclusion = createExclusion(namespace)
  const registered = new WeakMap<SyntheticAuthority, Scope>()

  function authorize(authority: SyntheticAuthority, target: ExecutionTarget) {
    const scope = registered.get(authority)
    if (!scope?.accepting || scope.failed || scope.target.operationId !== target.operationId
      || scope.target.profileId !== target.profileId) throw new DomainError('CONFLICT')
    return scope
  }

  function invalidate(scope: Scope, error: unknown) {
    scope.failed ??= storageError(error, 'RECOVERY_REQUIRED')
    clearTimeout(scope.timer)
  }

  function enqueue<T>(scope: Scope, task: () => Promise<T>): Promise<T> {
    const result = scope.queue.then(async () => {
      if (scope.failed) throw scope.failed
      try {
        return await task()
      } catch (error) {
        invalidate(scope, error)
        throw scope.failed
      }
    })
    scope.queue = result.then(() => {}, () => {})
    return result
  }

  function mutate(scope: Scope, mutation: Parameters<Metadata['mutate']>[3]) {
    return enqueue(scope, async () => {
      scope.expected = await scope.metadata.mutate(scope.target, scope.owner, scope.expected, mutation)
    })
  }

  function scheduleRenewal(scope: Scope) {
    if (!scope.accepting || scope.failed) return
    scope.timer = setTimeout(() => {
      if (!scope.accepting || scope.failed) return
      void mutate(scope, { type: 'renew' }).then(() => scheduleRenewal(scope), () => {})
    }, renewalIntervalMs)
  }

  async function run<T>(
    input: ExecutionTarget, work: (authority: SyntheticAuthority) => Promise<T> | T, signal?: AbortSignal,
  ) {
    const target = validate(targetSchema, input)
    return exclusion.profile(target.profileId, 'exclusive', () =>
      withCompatibleSyntheticDatabases(namespace, options, async connections => {
        function check() {
          for (const connection of Object.values(connections)) connection.check()
        }
        // Evidence is checked before granting authority. Interpretation and recovery of existing effects belong to 4D.
        for (const domain of ['health', 'kitchen'] as const) {
          if (await connections[domain].db.table('operationReceipts').get(target.operationId) !== undefined) {
            throw new DomainError('RECOVERY_REQUIRED')
          }
        }
        const metadata = executionMetadata(connections.core.db, check, options.now ?? Date.now)
        const expected = await metadata.acquire(target, ownerId)
        const scope: Scope = {
          target, owner: { ownerId, fencingToken: expected.fencingToken },
          expected, metadata, accepting: true, queue: Promise.resolve(),
        }
        // Functions cannot be structured-cloned. Only the registered identity has authority.
        const authority = Object.freeze(() => { throw new DomainError('CONFLICT') }) as unknown as SyntheticAuthority
        registered.set(authority, scope)
        scheduleRenewal(scope)
        try {
          return await work(authority)
        } finally {
          scope.accepting = false
          registered.delete(authority)
          clearTimeout(scope.timer)
          await scope.queue
          await scope.effect
          if (scope.failed) throw scope.failed
          await mutate(scope, { type: 'release' })
        }
      }), signal)
  }

  async function progress(authority: SyntheticAuthority, target: ExecutionTarget, input: { lastErrorCode: ErrorCode | null }) {
    const scope = authorize(authority, target)
    const { lastErrorCode } = validate(progressSchema, input)
    // Effect-derived step transitions belong to the coordinator.
    await mutate(scope, { type: 'progress', lastErrorCode })
  }

  async function verify(authority: SyntheticAuthority, target: ExecutionTarget) {
    const scope = authorize(authority, target)
    await enqueue(scope, () => scope.metadata.verify(scope.target, scope.owner, scope.expected))
  }

  async function apply<T>(authority: SyntheticAuthority, target: ExecutionTarget, effect: () => Promise<T>) {
    const scope = authorize(authority, target)
    if (scope.effect) throw new DomainError('CONFLICT')
    const execution = enqueue(scope, async () => {
      await scope.metadata.verify(scope.target, scope.owner, scope.expected)
    }).then(async () => {
      if (!scope.accepting || scope.failed) throw new DomainError('CONFLICT')
      try {
        const value = await effect()
        await enqueue(scope, () => scope.metadata.verify(scope.target, scope.owner, scope.expected))
        return value
      } catch (error) {
        invalidate(scope, error)
        throw scope.failed
      }
    })
    const settled = execution.then(() => {}, () => {})
    scope.effect = settled
    try {
      return await execution
    } finally {
      if (scope.effect === settled) scope.effect = undefined
    }
  }

  return {
    run, progress, verify, apply,
    renew: async (authority: SyntheticAuthority, target: ExecutionTarget) => {
      await mutate(authorize(authority, target), { type: 'renew' })
    },
  }
}
