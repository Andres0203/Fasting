import { DomainError } from '../errors/domain-error'

export type StoreDeclaration = Readonly<Record<string, string>>

export interface DatabaseDefinition {
  readonly name: string
  readonly versions: readonly VersionDeclaration[]
}

export interface VersionDeclaration {
  readonly version: number
  readonly stores: StoreDeclaration
  readonly transform?: (transaction: IDBTransaction) => Generator<IDBRequest, void, unknown>
}

export function nativeVersion(version: number) {
  // Dexie 4 maps each declared version to ten native versions.
  return version * 10
}

export function declaration(definition: DatabaseDefinition, version: number) {
  if (!Number.isSafeInteger(nativeVersion(version)) || version < 1
    || definition.versions.some((entry, index) => entry.version !== index + 1)) {
    throw new DomainError('SCHEMA_INCOMPATIBLE')
  }
  const target = definition.versions[version - 1]
  if (!target) throw new DomainError('SCHEMA_INCOMPATIBLE')
  return target
}

function keyPath(name: string) {
  return name.startsWith('[') ? name.slice(1, -1).split('+') : name
}

function hasKeyPath(actual: string | string[] | null, expected: string) {
  const path = keyPath(expected)
  return Array.isArray(path)
    ? Array.isArray(actual) && path.length === actual.length && path.every((part, index) => part === actual[index])
    : actual === path
}

export function checkStructure(db: IDBDatabase, stores: StoreDeclaration, transaction?: IDBTransaction) {
  const names = Object.keys(stores)
  if (db.objectStoreNames.length !== names.length || names.some(name => !db.objectStoreNames.contains(name))) {
    throw new DomainError('SCHEMA_INCOMPATIBLE')
  }
  const tx = transaction ?? db.transaction(names, 'readonly')
  for (const [name, definition] of Object.entries(stores)) {
    const table = tx.objectStore(name)
    const [primary, ...indexes] = definition.split(',')
    if (table.autoIncrement || !hasKeyPath(table.keyPath, primary) || table.indexNames.length !== indexes.length) {
      throw new DomainError('SCHEMA_INCOMPATIBLE')
    }
    for (const expected of indexes) {
      const unique = expected.startsWith('&')
      const indexName = unique ? expected.slice(1) : expected
      if (!table.indexNames.contains(indexName)) throw new DomainError('SCHEMA_INCOMPATIBLE')
      const index = table.index(indexName)
      if (index.unique !== unique || index.multiEntry || !hasKeyPath(index.keyPath, indexName)) {
        throw new DomainError('SCHEMA_INCOMPATIBLE')
      }
    }
  }
  return tx
}

// Apply additive changes only. Structure validation rejects removals and changed keys.
export function addStructure(db: IDBDatabase, transaction: IDBTransaction, stores: StoreDeclaration) {
  for (const [name, definition] of Object.entries(stores)) {
    const [primary, ...indexes] = definition.split(',')
    const table = db.objectStoreNames.contains(name)
      ? transaction.objectStore(name)
      : db.createObjectStore(name, { keyPath: keyPath(primary) })
    for (const expected of indexes) {
      const unique = expected.startsWith('&')
      const indexName = unique ? expected.slice(1) : expected
      if (!table.indexNames.contains(indexName)) table.createIndex(indexName, keyPath(indexName), { unique })
    }
  }
}
