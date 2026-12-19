import Dexie, { type Table, type Transaction } from 'dexie'
import { z } from 'zod'
import { definitions } from '../../databases/definitions'
import { DomainError } from '../../errors/domain-error'
import { insertReceiptInTransaction } from '../../repositories/operations/receipt-internal'
import { revisionSchema, validate } from '../../schemas'
import { operationInstantSchema } from '../../schemas/operations/common'
import { operationSchema, type Operation } from '../../schemas/operations/operation'
import { healthReceiptSchema, kitchenReceiptSchema, type HealthReceipt, type KitchenReceipt } from '../../schemas/operations/receipts'
import { healthStagingSchema, kitchenStagingSchema, type HealthStaging, type KitchenStaging } from '../../schemas/operations/staging'
import { canonicalJson, sha256 } from '../canonical'
import { readVersioned, storageBoundary } from '../validation'
import { matchesStaging, verifyPreparedEvidence } from '../verification'
import { applyRecords, healthTargets, kitchenTargets, verifyRecords } from './records'

type Domain = 'health' | 'kitchen'
type LocalStaging = HealthStaging | KitchenStaging
type LocalReceipt = HealthReceipt | KitchenReceipt

const contextSchema = z.strictObject({
  mode: z.literal('synthetic'),
  operation: z.unknown(),
  fencingToken: revisionSchema,
  appliedAt: operationInstantSchema,
})

export interface SyntheticExecution {
  mode: 'synthetic'
  operation: Operation
  fencingToken: number
  appliedAt: string
}

const configs = {
  health: { staging: healthStagingSchema, receipt: healthReceiptSchema, targets: healthTargets },
  kitchen: { staging: kitchenStagingSchema, receipt: kitchenReceiptSchema, targets: kitchenTargets },
}

function checkConnection(db: Dexie, domain: Domain) {
  if (!db.isOpen()) throw new DomainError('STORAGE_UNAVAILABLE')
  if (db.name !== definitions[domain].name || Dexie.currentTransaction) {
    throw new DomainError('VALIDATION_ERROR')
  }
}

async function localSnapshot(db: Dexie, domain: Domain, input: unknown) {
  const operation = readVersioned(operationSchema, input)
  const config = configs[domain]
  const readStaging = async (table: Table<unknown, string>) => {
    const raw = await table.get(operation.id)
    if (raw === undefined) throw new DomainError('RECOVERY_REQUIRED')
    return readVersioned<LocalStaging>(config.staging, raw)
  }
  const canonical = canonicalJson(await readStaging(db.table('operationStaging')))
  const hash = await sha256(canonical)
  const tables = ['operationStaging', 'operationReceipts', ...Object.values(config.targets).map(target => target.table)]

  return {
    operation, hash, tables,
    async stagingIn(tx: Transaction) {
      const staging = await readStaging(tx.table('operationStaging'))
      if (canonicalJson(staging) !== canonical || !matchesStaging(operation, staging)) {
        throw new DomainError('RECOVERY_REQUIRED')
      }
      return staging
    },
    async receiptIn(tx: Transaction) {
      const raw = await tx.table('operationReceipts').get(operation.id)
      return raw === undefined ? null : readVersioned<LocalReceipt>(config.receipt, raw)
    },
    parseReceipt(input: unknown) {
      return readVersioned<LocalReceipt>(config.receipt, input)
    },
  }
}

type LocalSnapshot = Awaited<ReturnType<typeof localSnapshot>>

async function verifyInReadTransaction(db: Dexie, snapshot: LocalSnapshot, expectedReceipt?: LocalReceipt) {
  try {
    await db.transaction('r', snapshot.tables, async tx => {
      const staging = await snapshot.stagingIn(tx)
      const receipt = await snapshot.receiptIn(tx)
      if (!receipt || (expectedReceipt && canonicalJson(receipt) !== canonicalJson(expectedReceipt))) {
        throw new DomainError('RECOVERY_REQUIRED')
      }
      verifyPreparedEvidence(snapshot.operation, staging, receipt, snapshot.hash)
      await verifyRecords(tx, staging)
    })
  } catch {
    // A failed verification is not evidence that the local write was rolled back.
    throw new DomainError('RECOVERY_REQUIRED')
  }
}

async function apply(db: Dexie, domain: Domain, input: SyntheticExecution) {
  const run = storageBoundary(() => checkConnection(db, domain))
  return run(async () => {
    canonicalJson(input)
    const { operation: context, fencingToken, appliedAt } = validate(contextSchema, input)
    const snapshot = await localSnapshot(db, domain, context)
    const { operation, hash, tables } = snapshot
    if (fencingToken > operation.fencingToken) throw new DomainError('CONFLICT')

    const result = await db.transaction('rw', tables, async tx => {
      const staging = await snapshot.stagingIn(tx)
      const receipt = await snapshot.receiptIn(tx)
      if (receipt) {
        verifyPreparedEvidence(operation, staging, receipt, hash)
        return { status: 'already_applied' as const, receipt }
      }

      if (operation.steps[domain] === 'applied' || operation.steps[domain] === 'verified') {
        throw new DomainError('RECOVERY_REQUIRED')
      }
      if (fencingToken !== operation.fencingToken || operation.type !== 'profile_update'
        || (operation.status !== 'pending' && operation.status !== 'running')) {
        throw new DomainError('CONFLICT')
      }
      const effects = await applyRecords(tx, staging)
      const preparedReceipt = snapshot.parseReceipt({
        operationId: operation.id, profileId: operation.profileId, operationType: operation.type,
        schemaVersion: operation.schemaVersion, domain, stagingHash: hash, fencingToken, effects, appliedAt,
      })
      const persisted = await insertReceiptInTransaction(tx, preparedReceipt)
      return { status: 'applied' as const, receipt: persisted }
    })
    await verifyInReadTransaction(db, snapshot, result.receipt)
    return result.status
  })
}

async function verify(db: Dexie, domain: Domain, operation: Operation) {
  const run = storageBoundary(() => checkConnection(db, domain))
  return run(async () => {
    const snapshot = await localSnapshot(db, domain, operation)
    await verifyInReadTransaction(db, snapshot)
  })
}

// Internal fixture entry points. No production connection or service exposes these writers.
export const applySyntheticHealth = (db: Dexie, context: SyntheticExecution) => apply(db, 'health', context)
export const applySyntheticKitchen = (db: Dexie, context: SyntheticExecution) => apply(db, 'kitchen', context)
export const verifyLocalHealth = (db: Dexie, operation: Operation) => verify(db, 'health', operation)
export const verifyLocalKitchen = (db: Dexie, operation: Operation) => verify(db, 'kitchen', operation)
