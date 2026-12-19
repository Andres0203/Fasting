import { type Transaction } from 'dexie'
import { definitions } from '../../databases/definitions'
import { DomainError } from '../../errors/domain-error'
import { canonicalJson } from '../../operations/canonical'
import { readVersioned, storageBoundary } from '../../operations/validation'
import { healthReceiptSchema, kitchenReceiptSchema, type HealthReceipt, type KitchenReceipt } from '../../schemas/operations/receipts'

// Internal transaction primitive. It neither starts a transaction nor grants
// authority to apply changes. Core receipt writes are reserved for 4C-C.
export async function insertReceiptInTransaction(tx: Transaction, input: HealthReceipt | KitchenReceipt) {
  const run = storageBoundary(() => {
    if (!tx.active || tx.mode !== 'readwrite') throw new DomainError('TRANSACTION_FAILED')
  })
  return run(async () => {
    const schema = tx.db.name === definitions.health.name ? healthReceiptSchema
      : tx.db.name === definitions.kitchen.name ? kitchenReceiptSchema : null
    if (!schema) throw new DomainError('VALIDATION_ERROR')
    const candidate = readVersioned<HealthReceipt | KitchenReceipt>(schema, input)
    const table = tx.table('operationReceipts')
    const raw = await table.get(candidate.operationId)
    if (raw !== undefined) {
      const existing = readVersioned<HealthReceipt | KitchenReceipt>(schema, raw)
      if (canonicalJson(existing) !== canonicalJson(candidate)) throw new DomainError('RECOVERY_REQUIRED')
      return existing
    }
    await table.add(candidate)
    return candidate
  })
}
