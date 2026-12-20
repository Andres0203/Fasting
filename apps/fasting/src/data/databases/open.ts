import Dexie from 'dexie'
import { DomainError } from '../errors/domain-error'
import { storageError } from '../errors/storage-error'
import { checkStructure, declaration, nativeVersion, type DatabaseDefinition } from '../migrations/schema'

export interface IndexedDBOptions {
  indexedDB?: IDBFactory
  IDBKeyRange?: typeof IDBKeyRange
  createIfMissing?: boolean
}

// Ordinary opens can initialize a new database but cannot upgrade an existing one.
export async function openDatabase(definition: DatabaseDefinition, version: number, options: IndexedDBOptions = {}) {
  let db: Dexie | undefined
  let failure: DomainError | undefined
  try {
    const factory = options.indexedDB ?? globalThis.indexedDB
    const keyRange = options.IDBKeyRange ?? globalThis.IDBKeyRange
    if (!factory || !keyRange) throw new DomainError('STORAGE_UNAVAILABLE')
    const { name } = definition
    const target = declaration(definition, version)
    let requested = false
    const pinnedFactory = {
      // Dexie 4 uses ten native versions per declared version. Reject its implicit
      // unversioned retry and schema-patch retry before either can touch storage.
      open(requestedName: string, requestedVersion?: number) {
        if (requested || requestedName !== name || requestedVersion !== nativeVersion(version)) {
          throw new DomainError('SCHEMA_INCOMPATIBLE')
        }
        requested = true
        const request = factory.open(name, requestedVersion)
        request.addEventListener('upgradeneeded', (event) => {
          if (event.oldVersion === 0 && options.createIfMissing !== false && !failure) return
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
    connection.version(version).stores(target.stores)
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
    const inspection = checkStructure(connection.backendDB(), target.stores)
    if (options.createIfMissing === false) {
      // The compatibility check can be followed immediately by a version upgrade.
      await new Promise<void>((resolve, reject) => {
        inspection.addEventListener('complete', () => resolve(), { once: true })
        inspection.addEventListener('abort', () => reject(inspection.error ?? new DomainError('TRANSACTION_FAILED')), { once: true })
      })
    }
    const check = () => {
      if (failure) throw failure
      if (!connection.isOpen()) throw new DomainError('STORAGE_UNAVAILABLE')
    }
    return { db: connection, check, close: () => connection.close() }
  } catch (error) {
    db?.close()
    throw failure ?? storageError(error, 'STORAGE_UNAVAILABLE')
  }
}
