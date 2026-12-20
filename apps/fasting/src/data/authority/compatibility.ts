import { definitions, supportedVersions } from '../databases/definitions'
import { openDatabase, type IndexedDBOptions } from '../databases/open'
import { DomainError } from '../errors/domain-error'
import { storageError } from '../errors/storage-error'
import { migrateDatabase } from '../migrations/migrate'
import { declaration, nativeVersion, type DatabaseDefinition } from '../migrations/schema'
import { uuidSchema, validate } from '../schemas/primitives'
import { createExclusion } from './locks'

export const domains = ['core', 'health', 'kitchen'] as const
export type Domain = typeof domains[number]
export const targetVersions = Object.freeze({ core: 2, health: 3, kitchen: 3 } as const)

export function syntheticDefinitions(namespace: string): Record<Domain, DatabaseDefinition> {
  const prefix = 'ritmo-authority-test-' + validate(uuidSchema, namespace).toLowerCase()
  function target(domain: Domain): DatabaseDefinition {
    const current = definitions[domain]
    return {
      name: prefix + '-' + domain,
      versions: [...current.versions.map(version => ({ ...version, stores: { ...version.stores } })), {
        version: targetVersions[domain],
        stores: { ...declaration(current, supportedVersions[domain]).stores },
      }],
    }
  }
  return { core: target('core'), health: target('health'), kitchen: target('kitchen') }
}

type Connection = Awaited<ReturnType<typeof openDatabase>>
type Connections = Record<Domain, Connection>

function syntheticCompatibility(namespace: string, options: IndexedDBOptions = {}) {
  const definitions = syntheticDefinitions(namespace)

  async function withConnections<T>(versions: Record<Domain, number>, work: (connections: Connections) => Promise<T>) {
    const opened: Partial<Record<Domain, Connection>> = {}
    try {
      for (const domain of domains) {
        opened[domain] = await openDatabase(definitions[domain], versions[domain], { ...options, createIfMissing: false })
      }
      const { core, health, kitchen } = opened
      if (!core || !health || !kitchen) throw new DomainError('STORAGE_UNAVAILABLE')
      for (const connection of [core, health, kitchen]) connection.check()
      return await work({ core, health, kitchen })
    } finally {
      Object.values(opened).forEach(connection => connection.close())
    }
  }

  // Call only while holding the infrastructure lock. Opens are pinned and never initialize missing bases.
  const withTarget = <T>(work: (connections: Connections) => Promise<T>) =>
    withConnections(targetVersions, work)

  async function migrate() {
    try {
      const factory = options.indexedDB ?? globalThis.indexedDB
      if (!factory?.databases) throw new DomainError('STORAGE_UNAVAILABLE')
      const observed = await factory.databases()
      const source = { ...supportedVersions } as Record<Domain, number>
      for (const domain of domains) {
        const version = observed.find(database => database.name === definitions[domain].name)?.version
        if (version === nativeVersion(targetVersions[domain])) source[domain] = targetVersions[domain]
        else if (version !== nativeVersion(supportedVersions[domain])) throw new DomainError('SCHEMA_INCOMPATIBLE')
      }
      // Validate all three before changing any version, then advance only pending domains.
      await withConnections(source, async () => {})
      for (const domain of domains) {
        if (source[domain] !== targetVersions[domain]) await migrateDatabase(definitions[domain], targetVersions[domain], factory)
      }
      await withTarget(async () => {})
    } catch (error) {
      throw storageError(error, 'STORAGE_UNAVAILABLE')
    }
  }

  return { withTarget, migrate }
}

export async function withCompatibleSyntheticDatabases<T>(
  namespace: string, options: IndexedDBOptions,
  work: (connections: Connections) => Promise<T>,
): Promise<T> {
  return syntheticCompatibility(namespace, options).withTarget(work)
}

export function migrateSyntheticTargets(namespace: string, options?: IndexedDBOptions, signal?: AbortSignal) {
  const compatibility = syntheticCompatibility(namespace, options)
  return createExclusion(namespace).migration(compatibility.migrate, signal)
}
