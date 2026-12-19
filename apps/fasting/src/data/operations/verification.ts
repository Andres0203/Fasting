import Dexie from 'dexie'
import { DomainError } from '../errors/domain-error'
import { refKey } from '../schemas/operations/common'
import type { Operation } from '../schemas/operations/operation'
import type { CoreStaging, HealthStaging, KitchenStaging } from '../schemas/operations/staging'
import type { CoreReceipt, HealthReceipt, KitchenReceipt } from '../schemas/operations/receipts'
import { canonicalJson, sha256 } from './canonical'

export type Staging = HealthStaging | KitchenStaging | CoreStaging
export type Receipt = HealthReceipt | KitchenReceipt | CoreReceipt

export function matchesStaging(operation: Operation, staging: Staging) {
  const intent = operation.intent[staging.domain]
  if (!intent || operation.id !== staging.operationId || operation.profileId !== staging.profileId
    || operation.type !== staging.operationType || operation.schemaVersion !== staging.schemaVersion
    || intent.targets.length !== staging.payload.length || intent.sourceDrafts.length !== staging.sourceDrafts.length) {
    return false
  }
  const sources = new Map(intent.sourceDrafts.map(source => [source.id, source.revision]))
  const targets = new Map(intent.targets.map(target => [refKey(target), target]))
  return staging.sourceDrafts.every(source => sources.get(source.id) === source.revision)
    && staging.payload.every(change => {
      const target = targets.get(refKey(change))
      return target?.action === change.action && target.expectedRevision === change.expectedRevision
    })
}

function verifyEvidenceFields(operation: Operation, staging: Staging, receipt: Receipt) {
  if (!matchesStaging(operation, staging) || receipt.operationId !== staging.operationId
    || receipt.profileId !== staging.profileId || receipt.operationType !== staging.operationType
    || receipt.domain !== staging.domain || receipt.schemaVersion !== staging.schemaVersion
    || receipt.fencingToken > operation.fencingToken || receipt.effects.length !== staging.payload.length) {
    throw new DomainError('RECOVERY_REQUIRED')
  }
  const changes = new Map(staging.payload.map(change => [refKey(change), change]))
  for (const effect of receipt.effects) {
    const change = changes.get(refKey(effect))
    if (!change || change.action !== effect.action || change.expectedRevision !== effect.previousRevision
      || change.record.revision !== effect.resultingRevision) throw new DomainError('RECOVERY_REQUIRED')
  }
}

export function verifyPreparedEvidence(operation: Operation, staging: Staging, receipt: Receipt, stagingHash: string) {
  verifyEvidenceFields(operation, staging, receipt)
  if (stagingHash !== receipt.stagingHash) throw new DomainError('RECOVERY_REQUIRED')
}

export async function verifyEvidence(operation: Operation, staging: Staging, receipt: Receipt) {
  if (Dexie.currentTransaction) throw new DomainError('TRANSACTION_FAILED')
  verifyEvidenceFields(operation, staging, receipt)
  if (await sha256(canonicalJson(staging)) !== receipt.stagingHash) throw new DomainError('RECOVERY_REQUIRED')
}
