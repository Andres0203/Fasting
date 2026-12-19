import { definitions, supportedVersions } from '../../../apps/fasting/src/data/databases/definitions'
import { openDatabase } from '../../../apps/fasting/src/data/databases/open'
import { migrateDatabase } from '../../../apps/fasting/src/data/migrations/migrate'
import { checkStructure, nativeVersion, type DatabaseDefinition } from '../../../apps/fasting/src/data/migrations/schema'

export const domains = ['core', 'health', 'kitchen'] as const
export type Domain = typeof domains[number]
export const target = { core: 2, health: 3, kitchen: 3 } as const
export { supportedVersions, openDatabase, migrateDatabase }

export function labDefinitions(run: string) {
  if (!/^[a-z0-9-]+$/.test(run)) throw new Error('Invalid synthetic namespace')
  const isolated = (domain: Domain): DatabaseDefinition => {
    const original = definitions[domain]
    return {
      name: `ritmo-lab-${run}-${domain}`,
      versions: [
        ...original.versions,
        { version: target[domain], stores: { ...original.versions.at(-1)!.stores } },
      ],
    }
  }
  return { core: isolated('core'), health: isolated('health'), kitchen: isolated('kitchen') }
}

export function labFactory(run: string, factory = indexedDB, seeRequest?: (domain: Domain, version: number | undefined, request: IDBOpenDBRequest) => void): IDBFactory {
  const lab = labDefinitions(run)
  return {
    open(name, version) {
      const domain = domains.find(key => definitions[key].name === name)
      if (!domain) throw new Error('Unexpected database name in historical client')
      const request = factory.open(lab[domain].name, version)
      seeRequest?.(domain, version, request)
      return request
    },
    cmp: factory.cmp.bind(factory),
    databases: () => factory.databases(),
    deleteDatabase() {
      throw new Error('Deletion is outside the compatibility lab')
    },
  }
}

export function requestResult<T>(request: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    request.addEventListener('success', () => resolve(request.result), { once: true })
    request.addEventListener('error', () => reject(request.error), { once: true })
  })
}

export function errorCode(error: unknown) {
  if (error && typeof error === 'object' && 'code' in error && typeof error.code === 'string') return error.code
  if (error instanceof Error) return error.name
  return 'UnknownError'
}

export async function outcome(promise: Promise<unknown>) {
  return promise.then(() => 'ok', errorCode)
}

export async function versions(run: string, factory = indexedDB) {
  const lab = labDefinitions(run)
  const known = await factory.databases()
  return domains.map(domain => known.find(database => database.name === lab[domain].name)?.version ?? null)
}

// Read-only observer for the experiment. A pre-existing database is required;
// even if it disappeared since enumeration, abort instead of creating one.
export async function compatible(run: string, factory = indexedDB) {
  const observed = await versions(run, factory)
  if (!domains.every((domain, index) => observed[index] === nativeVersion(target[domain]))) return false
  const lab = labDefinitions(run)
  for (const domain of domains) {
    const request = factory.open(lab[domain].name)
    request.addEventListener('upgradeneeded', () => request.transaction!.abort(), { once: true })
    try {
      const db = await requestResult(request)
      try {
        if (db.version !== nativeVersion(target[domain])) return false
        checkStructure(db, lab[domain].versions.at(-1)!.stores)
      } finally {
        db.close()
      }
    } catch {
      return false
    }
  }
  return true
}

// Test-only probe for exclusive migration. There is no profile lock, operation
// executor, persistent authority or recovery service in this fixture.
export async function withLabLock<T>(run: string, locks: LockManager | undefined, action: () => Promise<T>) {
  if (!locks) return 'LOCKS_UNAVAILABLE'
  return locks.request(`ritmo-lab-${run}-infra`, { mode: 'exclusive' }, action)
}

export async function migrateMissing(run: string, factory = indexedDB) {
  const observed = await versions(run, factory)
  if (!observed.every((version, index) => {
    const domain = domains[index]
    return version === nativeVersion(supportedVersions[domain]) || version === nativeVersion(target[domain])
  })) return 'SCHEMA_INCOMPATIBLE'
  const lab = labDefinitions(run)
  for (const [index, domain] of domains.entries()) {
    if (observed[index] !== nativeVersion(target[domain])) await migrateDatabase(lab[domain], target[domain], factory)
  }
  return await compatible(run, factory) ? 'compatible' : 'SCHEMA_INCOMPATIBLE'
}
