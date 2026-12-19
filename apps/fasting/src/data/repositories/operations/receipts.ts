import type Dexie from 'dexie'
import { z } from 'zod'
import { DomainError } from '../../errors/domain-error'
import { canonicalJson } from '../../operations/canonical'
import { readVersioned, storageBoundary } from '../../operations/validation'
import { verifyEvidence, type Receipt, type Staging } from '../../operations/verification'
import { operationSchema, type Operation } from '../../schemas/operations/operation'
import { uuidSchema, validate } from '../../schemas/primitives'

async function verifySnapshot<S>(read: () => Promise<S>, verify: (snapshot: S) => Promise<void>) {
  const snapshot = await read()
  const canonical = canonicalJson(snapshot)
  await verify(snapshot)
  const latest = await read().catch(error => {
    if (error instanceof DomainError && error.code === 'NOT_FOUND') throw new DomainError('RECOVERY_REQUIRED')
    throw error
  })
  if (canonicalJson(latest) !== canonical) throw new DomainError('RECOVERY_REQUIRED')
}

export function localReceiptRepository<S extends Staging, R extends Receipt>(
  db: Dexie, check: () => void, stagingSchema: z.ZodType<S>, receiptSchema: z.ZodType<R>,
) {
  const stagingTable = db.table<unknown, string>('operationStaging')
  const receiptTable = db.table<unknown, string>('operationReceipts')
  const run = storageBoundary(check)
  const decode = (raw: unknown) => readVersioned(receiptSchema, raw)
  const get = async (id: string) => decode(await receiptTable.get(validate(uuidSchema, id)))
  return {
    get: (id: string) => run(() => get(id)),
    listByProfile: (profileId: string) => run(async () =>
      (await receiptTable.where('profileId').equals(validate(uuidSchema, profileId)).toArray()).map(decode)),
    verify: (operation: Operation) => run(async () => {
      const plan = readVersioned(operationSchema, operation)
      await verifySnapshot(
        () => db.transaction('r', stagingTable, receiptTable, async () => {
          const receipt = await get(plan.id)
          const rawStaging = await stagingTable.get(plan.id)
          if (rawStaging === undefined) throw new DomainError('RECOVERY_REQUIRED')
          return { staging: readVersioned(stagingSchema, rawStaging), receipt }
        }),
        ({ staging, receipt }) => verifyEvidence(plan, staging, receipt),
      )
    }),
  }
}

export function coreReceiptRepository(db: Dexie, check: () => void) {
  const table = db.table<unknown, string>('operations')
  const run = storageBoundary(check)
  const decode = (raw: unknown) => readVersioned(operationSchema, raw)
  const get = async (id: string) => decode(await table.get(validate(uuidSchema, id)))
  function receipt(operation: Operation) {
    if (!operation.coreReceipt) throw new DomainError('NOT_FOUND')
    return operation.coreReceipt
  }
  return {
    get: (id: string) => run(async () => receipt(await get(id))),
    listByProfile: (profileId: string) => run(async () => {
      const id = validate(uuidSchema, profileId)
      const rows = await table.filter(row => row !== null && typeof row === 'object' && 'profileId' in row && row.profileId === id).toArray()
      return rows.map(decode).flatMap(row => row.coreReceipt ? [row.coreReceipt] : [])
    }),
    verify: (id: string) => run(() => verifySnapshot(
      () => get(id),
      async operation => {
        const stored = receipt(operation)
        if (!operation.coreStaging) throw new DomainError('RECOVERY_REQUIRED')
        await verifyEvidence(operation, operation.coreStaging, stored)
      },
    )),
  }
}
