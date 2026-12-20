import type Dexie from 'dexie'
import { DomainError, type ErrorCode } from '../errors/domain-error'
import { canonicalJson } from '../operations/canonical'
import { readVersioned, storageBoundary } from '../operations/validation'
import { operationSchema, type Operation } from '../schemas/operations/operation'
import { nextRevision, revisionSchema, validate } from '../schemas/primitives'

export const leaseDurationMs = 30_000
export const renewalIntervalMs = 10_000

export type ExecutionTarget = { operationId: string; profileId: string }
type Ownership = { ownerId: string; fencingToken: number }
type Mutation = { type: 'renew' } | { type: 'progress'; lastErrorCode: ErrorCode | null } | { type: 'release' }

function hasApplied(operation: Operation) {
  return operation.coreReceipt !== null || Object.values(operation.steps).some(step => step === 'applied' || step === 'verified')
}

export function executionMetadata(db: Dexie, check: () => void, now: () => number) {
  const table = db.table<unknown, string>('operations')
  const run = storageBoundary(check)
  const decode = (raw: unknown) => readVersioned(operationSchema, raw)

  async function read(target: ExecutionTarget) {
    const current = decode(await table.get(target.operationId))
    if (current.id !== target.operationId || current.profileId !== target.profileId) throw new DomainError('CONFLICT')
    return current
  }

  async function write(current: Operation, fields: Partial<Operation>, timestamp: number) {
    const updated = decode({
      ...current, ...fields,
      revision: nextRevision(current.revision, current.revision),
      updatedAt: new Date(Math.max(timestamp, Date.parse(current.updatedAt))).toISOString(),
    })
    check()
    await table.put(updated)
    return updated
  }

  async function currentOwned(target: ExecutionTarget, owned: Ownership, expected: Operation) {
    const current = await read(target)
    if (current.ownerId !== owned.ownerId || current.fencingToken !== owned.fencingToken
      || current.revision !== expected.revision || canonicalJson(current) !== canonicalJson(expected)) {
      throw new DomainError('CONFLICT')
    }
    check()
    return current
  }

  return {
    acquire: (target: ExecutionTarget, ownerId: string) => run(() => db.transaction('rw', table, async () => {
      const current = await read(target)
      // Reconciliation of persisted ownership or effects requires 4D's recovery protocol.
      if (current.ownerId !== null || current.status === 'recovery_required' || hasApplied(current)) {
        throw new DomainError('RECOVERY_REQUIRED')
      }
      if (current.status !== 'pending' && current.status !== 'running') throw new DomainError('CONFLICT')
      for (const raw of await table.toArray()) {
        const other = decode(raw)
        if (other.id !== current.id && other.profileId === current.profileId && other.status !== 'completed'
          && (other.status === 'running' || other.status === 'recovery_required' || other.ownerId !== null || hasApplied(other))) {
          throw new DomainError('CONFLICT')
        }
      }
      const timestamp = now()
      return write(current, {
        ownerId,
        fencingToken: validate(revisionSchema, current.fencingToken + 1),
        leaseExpiresAt: new Date(timestamp + leaseDurationMs).toISOString(),
      }, timestamp)
    })),
    verify: (target: ExecutionTarget, owned: Ownership, expected: Operation) =>
      run(() => db.transaction('r', table, () => currentOwned(target, owned, expected))),
    mutate: (target: ExecutionTarget, owned: Ownership, expected: Operation, mutation: Mutation) =>
      run(() => db.transaction('rw', table, async () => {
        const current = await currentOwned(target, owned, expected)
        const timestamp = now()
        switch (mutation.type) {
          case 'renew':
            return write(current, {
              leaseExpiresAt: new Date(Math.max(timestamp + leaseDurationMs, Date.parse(current.leaseExpiresAt!))).toISOString(),
            }, timestamp)
          case 'progress':
            return write(current, { lastErrorCode: mutation.lastErrorCode }, timestamp)
          case 'release':
            return write(current, { ownerId: null, leaseExpiresAt: null }, timestamp)
        }
      })),
  }
}
