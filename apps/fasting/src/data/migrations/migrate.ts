import { DomainError } from '../errors/domain-error'
import { storageError } from '../errors/storage-error'
import { addStructure, checkStructure, declaration, nativeVersion, type DatabaseDefinition } from './schema'

export async function migrateDatabase(definition: DatabaseDefinition, target: number, factory?: IDBFactory) {
  const destination = declaration(definition, target)
  return new Promise<void>((resolve, reject) => {
    let request: IDBOpenDBRequest
    try {
      const indexedDB = factory ?? globalThis.indexedDB
      if (!indexedDB) throw new DomainError('STORAGE_UNAVAILABLE')
      request = indexedDB.open(definition.name, nativeVersion(target))
    } catch (error) {
      reject(storageError(error, 'STORAGE_UNAVAILABLE'))
      return
    }

    let failure: DomainError | undefined
    request.onblocked = () => {
      failure = new DomainError('DATABASE_BLOCKED')
      reject(failure)
    }
    request.onerror = () => reject(failure ?? storageError(request.error, 'TRANSACTION_FAILED'))
    request.onupgradeneeded = event => {
      const db = request.result
      const tx = request.transaction!
      const fail = (error: unknown) => {
        failure ??= storageError(error, 'TRANSACTION_FAILED')
        tx.abort()
      }
      tx.addEventListener('error', event => {
        const failed = event.target as IDBRequest
        failure ??= storageError(failed.error, 'TRANSACTION_FAILED')
        // Let IndexedDB abort and roll back the upgrade.
      })
      try {
        if (failure) throw failure
        const source = event.oldVersion / 10
        checkStructure(db, declaration(definition, source).stores, tx)

        // A generator resumes only in IndexedDB success handlers, while the
        // versionchange transaction is still active. No external awaits can commit it early.
        function* steps() {
          for (const step of definition.versions.slice(source, target)) {
            addStructure(db, tx, step.stores)
            checkStructure(db, step.stores, tx)
            if (step.transform) yield* step.transform(tx)
            checkStructure(db, step.stores, tx)
          }
        }
        const pending = steps()
        const advance = (result?: unknown) => {
          try {
            const step = pending.next(result)
            if (step.done) return
            const operation = step.value
            if (operation?.transaction !== tx || operation.readyState !== 'pending') {
              throw new DomainError('TRANSACTION_FAILED')
            }
            operation.addEventListener('success', () => advance(operation.result), { once: true })
          } catch (error) {
            fail(error)
          }
        }
        advance()
      } catch (error) {
        fail(error)
      }
    }
    request.onsuccess = () => {
      const db = request.result
      try {
        if (failure) throw failure
        checkStructure(db, destination.stores)
        resolve()
      } catch (error) {
        reject(storageError(error, 'TRANSACTION_FAILED'))
      } finally {
        db.close()
      }
    }
  })
}
