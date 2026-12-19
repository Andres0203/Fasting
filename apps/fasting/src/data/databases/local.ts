import Dexie from 'dexie'
import { DomainError } from '../errors/domain-error'
import { storageError } from '../errors/storage-error'
import { coreRepositories, healthRepositories, kitchenRepositories } from '../repositories/entities'
import { inspectIntegrity } from './integrity'

export const contractVersion = 1
export const supportedVersions = { core: 1, health: 1, kitchen: 1 } as const
const stores = {
  core: {
    appState: 'id', preferences: 'profileId', appearance: 'profileId',
    metricVisibility: '[profileId+metricKey],profileId', consents: '[profileId+consentKey],profileId',
    consentEvents: 'id,[profileId+occurredAt]', operations: 'id,status,updatedAt',
  },
  health: {
    profiles: 'id', goals: 'id,[profileId+status]', measurements: 'id,[profileId+type+measuredAt]',
    fastingPreferences: 'profileId', healthProfiles: 'profileId', drafts: 'id,&[profileId+formKey]',
  },
  kitchen: { dietaryPreferences: 'profileId', drafts: 'id,&[profileId+formKey]' },
}

export interface StorageOptions {
  indexedDB?: IDBFactory
  IDBKeyRange?: typeof IDBKeyRange
  now?: () => Date
  newEventId?: () => string
}

function keyName(path: string | string[] | null) {
  return Array.isArray(path) ? '[' + path.join('+') + ']' : path
}

// Verify the native metadata, including unexpected stores and indexes of the same version.
function checkStructure(native: IDBDatabase, declaration: Record<string, string>) {
  const names = Object.keys(declaration)
  if (native.objectStoreNames.length !== names.length || names.some(name => !native.objectStoreNames.contains(name))) {
    throw new DomainError('SCHEMA_INCOMPATIBLE')
  }
  const tx = native.transaction(names, 'readonly')
  for (const [name, definition] of Object.entries(declaration)) {
    const table = tx.objectStore(name)
    const [primary, ...indexes] = definition.split(',')
    if (table.autoIncrement || keyName(table.keyPath) !== primary || table.indexNames.length !== indexes.length) {
      throw new DomainError('SCHEMA_INCOMPATIBLE')
    }
    for (const expected of indexes) {
      const unique = expected.startsWith('&')
      const indexName = unique ? expected.slice(1) : expected
      if (!table.indexNames.contains(indexName)) throw new DomainError('SCHEMA_INCOMPATIBLE')
      const index = table.index(indexName)
      if (index.unique !== unique || index.multiEntry || keyName(index.keyPath) !== indexName) {
        throw new DomainError('SCHEMA_INCOMPATIBLE')
      }
    }
  }
}

async function connect<T>(domain: keyof typeof stores, options: StorageOptions,
  repositories: (db: Dexie, options: StorageOptions, check: () => void) => T) {
  let db: Dexie | undefined
  let failure: DomainError | undefined
  try {
    const factory = options.indexedDB ?? globalThis.indexedDB
    const keyRange = options.IDBKeyRange ?? globalThis.IDBKeyRange
    if (!factory || !keyRange) throw new DomainError('STORAGE_UNAVAILABLE')
    const name = 'ritmo-' + domain
    const version = supportedVersions[domain]
    const pinnedFactory = {
      // Dexie 4 uses ten native versions per declared version. Reject its implicit
      // unversioned retry and schema-patch retry before either can touch storage.
      open(requestedName: string, requestedVersion?: number) {
        if (requestedName !== name || requestedVersion !== version * 10) {
          throw new DomainError('SCHEMA_INCOMPATIBLE')
        }
        const request = factory.open(name, requestedVersion)
        request.addEventListener('upgradeneeded', (event) => {
          if (event.oldVersion === 0 && !failure) return
          failure ??= new DomainError('SCHEMA_INCOMPATIBLE')
          event.stopImmediatePropagation()
          request.transaction!.abort()
        })
        request.addEventListener('success', (event) => {
          if (!failure) return
          // A native request can still finish after a blocked opening was rejected.
          event.stopImmediatePropagation()
          request.result.close()
        })
        return request
      },
      databases: () => factory.databases(),
    }
    const connection = new Dexie(name, { indexedDB: pinnedFactory, IDBKeyRange: keyRange, autoOpen: false, cache: 'disabled' })
    db = connection
    connection.version(version).stores(stores[domain])
    connection.on('versionchange', () => {
      failure = new DomainError('SCHEMA_INCOMPATIBLE')
      connection.close()
      return false
    })
    const blocked = new Promise<never>((_, reject) => {
      connection.on('blocked', () => {
        failure = new DomainError('DATABASE_BLOCKED')
        reject(failure)
        return false
      })
    })
    await Promise.race([connection.open(), blocked])
    checkStructure(connection.backendDB(), stores[domain])
    const check = () => {
      if (failure) throw failure
      if (!connection.isOpen()) throw new DomainError('STORAGE_UNAVAILABLE')
    }
    return {
      ...repositories(connection, options, check),
      checkIntegrity: () => inspectIntegrity(connection, domain, check),
      close: () => connection.close(),
    }
  } catch (error) {
    db?.close()
    throw failure ?? storageError(error, 'STORAGE_UNAVAILABLE')
  }
}

export const openCore = (options: StorageOptions = {}) => connect('core', options, coreRepositories)
export const openHealth = (options: StorageOptions = {}) => connect('health', options, healthRepositories)
export const openKitchen = (options: StorageOptions = {}) => connect('kitchen', options, kitchenRepositories)
