import { supportedVersions } from '../../apps/fasting/src/data/databases/definitions'
import { openDatabase, type IndexedDBOptions } from '../../apps/fasting/src/data/databases/open'
import { domains, syntheticDefinitions, targetVersions } from '../../apps/fasting/src/data/authority/compatibility'
import { operationSchema, type Operation } from '../../apps/fasting/src/data/schemas/operations/operation'
import { coreFixture, coreProfileId, coreId } from './core-application'

export { createExclusion, lockNames } from '../../apps/fasting/src/data/authority/locks'
export { createSyntheticAuthority } from '../../apps/fasting/src/data/authority/synthetic'
export { domains, migrateSyntheticTargets, syntheticDefinitions, targetVersions } from '../../apps/fasting/src/data/authority/compatibility'
export { definitions, supportedVersions } from '../../apps/fasting/src/data/databases/definitions'
export { openDatabase, operationSchema }

export const executionTarget = { operationId: coreId, profileId: coreProfileId }
export const secondTarget = {
  operationId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  profileId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
}
export const originTime = Date.parse('2026-12-20T11:00:00Z')

export function preparedOperation(target = executionTarget, overrides: Partial<Operation> = {}) {
  const baseline = coreFixture().operation
  const coreStaging = baseline.coreStaging!
  const data = {
    ...baseline, id: target.operationId, profileId: target.profileId, status: 'pending', revision: 1,
    attemptCount: 0, fencingToken: 0, lastErrorCode: null,
    coreStaging: { ...coreStaging, operationId: target.operationId, profileId: target.profileId,
      payload: coreStaging.payload.map(change => ({
        ...change, entityId: target.profileId, record: { ...change.record, profileId: target.profileId },
      })),
    },
    intent: { ...baseline.intent, core: {
      ...baseline.intent.core!, targets: baseline.intent.core!.targets.map(ref => ({ ...ref, entityId: target.profileId })),
    } },
  }
  return operationSchema.parse({ ...data, ...overrides })
}

export async function seedAuthority(namespace: string, options: IndexedDBOptions = {}, operations = [preparedOperation()]) {
  const definitions = syntheticDefinitions(namespace)
  for (const domain of domains) {
    const { db, close } = await openDatabase(definitions[domain], supportedVersions[domain], options)
    try {
      if (domain === 'core') await db.table('operations').bulkAdd(operations)
    } finally {
      close()
    }
  }
}

export async function readAuthority(namespace: string, target = executionTarget, options: IndexedDBOptions = {}) {
  const connection = await openDatabase(syntheticDefinitions(namespace).core, targetVersions.core,
    { ...options, createIfMissing: false })
  try {
    return operationSchema.parse(await connection.db.table('operations').get(target.operationId))
  } finally {
    connection.close()
  }
}

export function deferred<T = void>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(finish => { resolve = finish })
  return { promise, resolve }
}
