// @vitest-environment node
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { expect, it } from 'vitest'
import { definitions } from '../apps/fasting/src/data/databases/definitions'
import {
  compatible, domains, labDefinitions, labFactory, migrateDatabase, migrateMissing,
  openDatabase, requestResult, supportedVersions, target, versions, withLabLock,
} from './fixtures/compatibility-lab/databases'

it('aísla los nombres, mantiene exactamente los 19 stores y cambia solo las versiones de laboratorio', () => {
  const isolated = labDefinitions('unit')
  const latest = domains.map(domain => isolated[domain].versions.at(-1)!)
  expect(latest.map(entry => entry.version)).toEqual([2, 3, 3])
  expect(latest.map(entry => Object.keys(entry.stores).length)).toEqual([7, 8, 4])
  for (const domain of domains) {
    const original = definitions[domain].versions.at(-1)!
    expect(isolated[domain].name).toBe('ritmo-lab-unit-' + domain)
    expect(isolated[domain].versions.at(-1)!.stores).toEqual(original.stores)
    expect(isolated[domain].versions.at(-1)!.stores).not.toBe(original.stores)
  }
  expect(supportedVersions).toEqual({ core: 1, health: 2, kitchen: 2 })
})

it('rechaza nombres ajenos, borrados y falta de Web Locks sin invocar la migración', async () => {
  const native = new IDBFactory()
  const factory = labFactory('unit', native)
  expect(() => factory.open('unexpected-db', 10)).toThrow()
  expect(() => factory.deleteDatabase(definitions.core.name)).toThrow()
  const fail = async () => { throw new Error('Migration should not run') }
  expect(await withLabLock('unit', undefined, fail)).toBe('LOCKS_UNAVAILABLE')
  expect(await native.databases()).toEqual([])
})

it('requiere las tres versiones, preserva filas y solo avanza las pendientes', async () => {
  const run = 'unit'
  const indexedDB = new IDBFactory()
  const lab = labDefinitions(run)
  const row = { id: 'fixture', revision: 1 }
  for (const domain of domains) {
    const connection = await openDatabase(lab[domain], supportedVersions[domain], { indexedDB, IDBKeyRange })
    if (domain === 'core') await connection.db.table('appState').add(row)
    connection.close()
  }
  expect(await compatible(run, indexedDB)).toBe(false)
  await migrateDatabase(lab.core, target.core, indexedDB)
  expect(await compatible(run, indexedDB)).toBe(false)
  expect(await versions(run, indexedDB)).toEqual([20, 20, 20])
  expect(await migrateMissing(run, indexedDB)).toBe('compatible')
  expect(await versions(run, indexedDB)).toEqual([20, 30, 30])
  const reopened = await openDatabase(lab.core, target.core, { indexedDB, IDBKeyRange })
  try {
    expect(await reopened.db.table('appState').toArray()).toEqual([row])
  } finally {
    reopened.close()
  }
})

it('deniega una estructura incompatible aun cuando las versiones coincidan y preserva la evidencia', async () => {
  const run = 'unit'
  const indexedDB = new IDBFactory()
  const lab = labDefinitions(run)
  const init = indexedDB.open(lab.core.name, 20)
  init.onupgradeneeded = () => init.result.createObjectStore('unexpected')
  ;(await requestResult(init)).close()
  for (const domain of ['health', 'kitchen'] as const) {
    const connection = await openDatabase(lab[domain], target[domain], { indexedDB, IDBKeyRange })
    connection.close()
  }
  expect(await versions(run, indexedDB)).toEqual([20, 30, 30])
  expect(await compatible(run, indexedDB)).toBe(false)
  expect(await migrateMissing(run, indexedDB)).toBe('SCHEMA_INCOMPATIBLE')
  const preserved = await requestResult(indexedDB.open(lab.core.name))
  expect([...preserved.objectStoreNames]).toEqual(['unexpected'])
  preserved.close()
})
