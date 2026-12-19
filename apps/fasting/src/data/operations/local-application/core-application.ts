import Dexie, { type Table } from 'dexie'
import { z } from 'zod'
import { definitions } from '../../databases/definitions'
import { DomainError } from '../../errors/domain-error'
import { nextRevision, revisionSchema, uuidSchema, validate } from '../../schemas'
import { expectedEffects } from '../../schemas/operations/effects'
import { operationInstantSchema } from '../../schemas/operations/common'
import { operationSchema, type Operation } from '../../schemas/operations/operation'
import { coreReceiptSchema, type CoreReceipt } from '../../schemas/operations/receipts'
import { canonicalJson, sha256 } from '../canonical'
import { readVersioned, storageBoundary } from '../validation'
import { matchesStaging, verifyPreparedEvidence } from '../verification'
import type { SyntheticExecution } from './application'
import { applyCoreRecords, verifyCoreRecords } from './core-records'

const coreContext = z.strictObject({
  mode: z.literal('synthetic'),
  operation: z.unknown(),
  fencingToken: revisionSchema,
  appliedAt: operationInstantSchema,
})
const operationStructure = z.strictObject({
  ...operationSchema.shape, coreStaging: z.unknown(), coreReceipt: z.unknown(),
})

function readCoreOperation(raw: unknown) {
  const row = readVersioned(operationStructure, raw)
  const applied = row.steps.core === 'applied' || row.steps.core === 'verified'
  if ((row.coreReceipt !== null) !== applied || (row.coreReceipt && (
    !row.coreStaging || row.terminationReason === 'cancelled'
  ))) throw new DomainError('RECOVERY_REQUIRED')
  // Invalid pending input is a validation error. Malformed committed evidence
  // requires review and must remain untouched.
  if (!applied) validate(operationSchema.shape.coreStaging, row.coreStaging)

  const result = operationSchema.safeParse(row)
  if (result.success) return result.data
  if (result.error.issues.some(issue => issue.path[0] === 'coreReceipt' || issue.path[0] === 'coreStaging')) {
    throw new DomainError('RECOVERY_REQUIRED')
  }
  throw new DomainError('VALIDATION_ERROR')
}

function stagingOf(operation: Operation) {
  const staging = operation.coreStaging
  if (!staging) throw new DomainError('NOT_FOUND')
  if (!matchesStaging(operation, staging)) throw new DomainError('RECOVERY_REQUIRED')
  return staging
}

function checkCore(db: Dexie) {
  if (!db.isOpen()) throw new DomainError('STORAGE_UNAVAILABLE')
  if (db.name !== definitions.core.name || Dexie.currentTransaction) throw new DomainError('VALIDATION_ERROR')
}

async function readOperation(table: Table<unknown, string>, id: string) {
  return readCoreOperation(await table.get(validate(uuidSchema, id)))
}

async function prepareSnapshot(operation: Operation) {
  const staging = stagingOf(operation)
  const canonical = canonicalJson(staging)
  const hash = await sha256(canonical)
  const tables = ['operations']
  if (staging.payload.some(change => change.entityType === 'routine_preference')) tables.push('preferences')
  if (staging.payload.some(change => change.entityType === 'app_state')) tables.push('appState')
  if (staging.payload.some(change => change.entityType === 'consent')) tables.push('consents', 'consentEvents')
  return { id: operation.id, canonical, hash, tables }
}

type Snapshot = Awaited<ReturnType<typeof prepareSnapshot>>

function verifyCoreEvidence(snapshot: Snapshot, operation: Operation, expected?: CoreReceipt) {
  const { coreStaging: staging, coreReceipt: receipt } = operation
  if (!staging || !receipt || canonicalJson(staging) !== snapshot.canonical
    || (expected && canonicalJson(receipt) !== canonicalJson(expected))
    || (operation.type === 'profile_update' && staging.payload.some(change => change.entityType === 'app_state'))) {
    throw new DomainError('RECOVERY_REQUIRED')
  }
  verifyPreparedEvidence(operation, staging, receipt, snapshot.hash)
  return staging
}

async function verifyInCore(db: Dexie, snapshot: Snapshot, receipt?: CoreReceipt) {
  try {
    await db.transaction('r', snapshot.tables, async tx => {
      const operation = await readOperation(tx.table('operations'), snapshot.id)
      const staging = verifyCoreEvidence(snapshot, operation, receipt)
      await verifyCoreRecords(tx, staging)
    })
  } catch {
    // A failed or interrupted verification cannot roll back a committed write.
    throw new DomainError('RECOVERY_REQUIRED')
  }
}

export async function applySyntheticCore(db: Dexie, input: SyntheticExecution) {
  const run = storageBoundary(() => checkCore(db))
  return run(async () => {
    canonicalJson(input)
    const { operation: raw, fencingToken, appliedAt } = validate(coreContext, input)
    const context = readCoreOperation(raw)
    const provided = canonicalJson(context)
    const persisted = await readOperation(db.table('operations'), context.id)
    if (canonicalJson(persisted) !== provided || fencingToken > persisted.fencingToken) throw new DomainError('CONFLICT')

    const snapshot = await prepareSnapshot(persisted)
    const result = await db.transaction('rw', snapshot.tables, async tx => {
      const operations = tx.table<unknown, string>('operations')
      const operation = await readOperation(operations, context.id)
      if (operation.revision !== context.revision || canonicalJson(operation) !== provided) throw new DomainError('CONFLICT')
      if (operation.coreReceipt) {
        verifyCoreEvidence(snapshot, operation)
        return { status: 'already_applied' as const, receipt: operation.coreReceipt }
      }
      if (fencingToken !== operation.fencingToken || operation.type !== 'profile_update'
        || (operation.status !== 'pending' && operation.status !== 'running')
        || operation.steps.core !== 'prepared') throw new DomainError('CONFLICT')

      const staging = stagingOf(operation)
      if (staging.payload.some(change => change.entityType === 'app_state')) throw new DomainError('VALIDATION_ERROR')
      const receipt = validate(coreReceiptSchema, {
        operationId: operation.id, operationType: operation.type, profileId: operation.profileId,
        schemaVersion: operation.schemaVersion, domain: 'core', stagingHash: snapshot.hash, fencingToken, appliedAt,
        effects: expectedEffects(staging),
      })
      const updated = readCoreOperation({
        ...operation, coreReceipt: receipt, steps: { ...operation.steps, core: 'applied' },
        revision: nextRevision(context.revision, operation.revision), updatedAt: appliedAt,
      })
      await applyCoreRecords(tx, staging)
      await operations.put(updated)
      return { status: 'applied' as const, receipt }
    })
    await verifyInCore(db, snapshot, result.receipt)
    return result.status
  })
}

export async function verifyLocalCore(db: Dexie, operationId: string) {
  const run = storageBoundary(() => checkCore(db))
  return run(async () => {
    const operation = await readOperation(db.table('operations'), operationId)
    if (!operation.coreReceipt) throw new DomainError('NOT_FOUND')
    const snapshot = await prepareSnapshot(operation)
    await verifyInCore(db, snapshot, operation.coreReceipt)
  })
}
