import { openCore, openHealth, openKitchen } from '../../../apps/fasting/src/data/databases/local'
import { definitions } from '../../../apps/fasting/src/data/databases/definitions'
import { applySyntheticCore, coreFixture } from '../core-application'
import { applySyntheticHealth, applySyntheticKitchen, healthStage, kitchenStage, localScenario } from '../local-application'
import { migrationRecords, syntheticMetadata } from '../migrations'
import { domains, labDefinitions, labFactory, openDatabase, supportedVersions, type Domain } from './databases'

export * from './databases'
export { openCore, openHealth, openKitchen, migrationRecords }
export { observeMigration } from '../migrations'

export async function seedBasic(run: string) {
  const definitions = labDefinitions(run)
  for (const domain of domains) {
    const connection = await openDatabase(definitions[domain], supportedVersions[domain])
    connection.close()
  }
}

export async function seedEvidence(run: string) {
  const options = { indexedDB: labFactory(run) }
  const core = await openDatabase(definitions.core, supportedVersions.core, options)
  try {
    const { operation, context } = coreFixture()
    await core.db.table('operations').add(operation)
    await applySyntheticCore(core.db, context)
    const profileId = operation.profileId
    await core.db.table('appearance').add({ profileId, theme: 'dark', transparency: 'auto', motion: 'auto', ...syntheticMetadata })
  } finally {
    core.close()
  }
  const health = await openDatabase(definitions.health, supportedVersions.health, options)
  try {
    await health.db.table('drafts').add(migrationRecords.healthDraft)
    await health.db.table('operationStaging').add(healthStage)
    await applySyntheticHealth(health.db, localScenario(healthStage).context)
  } finally {
    health.close()
  }
  const kitchen = await openDatabase(definitions.kitchen, supportedVersions.kitchen, options)
  try {
    await kitchen.db.table('drafts').add(migrationRecords.kitchenDraft)
    await kitchen.db.table('operationStaging').add(kitchenStage)
    await applySyntheticKitchen(kitchen.db, localScenario(kitchenStage).context)
  } finally {
    kitchen.close()
  }
}

export async function snapshot(run: string, versions: number[]) {
  const lab = labDefinitions(run)
  const snapshot = {} as Record<Domain, Record<string, unknown[]>>
  for (const [index, domain] of domains.entries()) {
    const connection = await openDatabase(lab[domain], versions[index])
    try {
      const tables = connection.db.tables
      snapshot[domain] = Object.fromEntries(await connection.db.transaction('r', tables, async () =>
        Promise.all(tables.map(async table => [table.name, await table.toArray()] as const))))
    } finally {
      connection.close()
    }
  }
  return snapshot
}
