import type Dexie from 'dexie'
import { z } from 'zod'
import type { StorageOptions } from '../../databases/local'
import { DomainError } from '../../errors/domain-error'
import { operationStatusSchema } from '../../schemas/enums'
import { operationSchema, type Operation } from '../../schemas/operations/operation'
import { nextRevision, uuidSchema, validate } from '../../schemas/primitives'
import { canonicalJson } from '../../operations/canonical'
import { readVersioned, storageBoundary } from '../../operations/validation'

const { id, profileId, type, intent, lastErrorCode } = operationSchema.shape
const createSchema = z.strictObject({ id, profileId, type, intent })
const preparationFields = z.strictObject({ lastErrorCode })

export function operationRepository(db: Dexie, options: StorageOptions, check: () => void) {
  const table = db.table<unknown, string>('operations')
  const run = storageBoundary(check)
  const now = () => (options.now?.() ?? new Date()).toISOString()
  const get = async (id: string) => readVersioned(operationSchema, await table.get(validate(uuidSchema, id)))
  const decode = (raw: unknown) => readVersioned(operationSchema, raw)
  const step = (intent: Operation['intent'][keyof Operation['intent']]) => intent ? 'pending' : 'not_required'

  return {
    create: (input: z.input<typeof createSchema>) => run(() => db.transaction('rw', table, async () => {
      canonicalJson(input)
      const initial = validate(createSchema, input)
      const existing = await table.get(initial.id)
      if (existing !== undefined) {
        decode(existing)
        throw new DomainError('CONFLICT')
      }
      const at = now()
      const record = decode({
        ...initial, schemaVersion: 1, status: 'pending', revision: 1, attemptCount: 0,
        ownerId: null, leaseExpiresAt: null, fencingToken: 0, lastErrorCode: null, completedAt: null,
        terminationReason: null, coreStaging: null, coreReceipt: null, createdAt: at, updatedAt: at,
        steps: { health: step(initial.intent.health), kitchen: step(initial.intent.kitchen), core: step(initial.intent.core) },
      })
      await table.add(record)
      return record
    })),
    get: (id: string) => run(() => get(id)),
    listByProfile: (profileId: string) => run(async () => {
      const id = validate(uuidSchema, profileId)
      const rows = await table.filter(row => row !== null && typeof row === 'object' && 'profileId' in row && row.profileId === id).toArray()
      return rows.map(decode)
    }),
    listByStatus: (status: Operation['status']) => run(async () =>
      (await table.where('status').equals(validate(operationStatusSchema, status)).toArray()).map(decode)),
    updateExecution: (id: string, expectedRevision: number, input: z.input<typeof preparationFields>) =>
      run(() => db.transaction('rw', table, async () => {
        canonicalJson(input)
        const { lastErrorCode } = validate(preparationFields, input)
        const current = await get(id)
        const revision = nextRevision(expectedRevision, current.revision)
        if (current.status !== 'pending') throw new DomainError('CONFLICT')
        const updated = decode({ ...current, revision, lastErrorCode, updatedAt: now() })
        await table.put(updated)
        return updated
      })),
  }
}
