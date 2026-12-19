// @vitest-environment node
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { beforeEach, expect, it, vi } from 'vitest'
import {
  definitions, migrateHealth, migrateKitchen, migrationRecords, openDatabase, openHealth, openKitchen,
} from './fixtures/migrations'

let factory: IDBFactory
const options = () => ({ indexedDB: factory, IDBKeyRange })
beforeEach(() => { factory = new IDBFactory() })

async function seedHealth() {
  const health = await openDatabase(definitions.health, 1, options())
  await health.db.table('profiles').add(migrationRecords.profile)
  await health.db.table('drafts').add(migrationRecords.healthDraft)
  return health
}

async function seedKitchen() {
  const kitchen = await openDatabase(definitions.kitchen, 1, options())
  await kitchen.db.table('dietaryPreferences').add(migrationRecords.dietary)
  await kitchen.db.table('drafts').add(migrationRecords.kitchenDraft)
  return kitchen
}

it('migra ambas bases explícitamente, conserva filas y borradores y reanuda desde una migración parcial', async () => {
  const previousHealth = await seedHealth()
  const previousKitchen = await seedKitchen()
  previousKitchen.close()
  const id = migrationRecords.profile.id
  await migrateHealth(factory)
  expect(() => previousHealth.check()).toThrow(expect.objectContaining({ code: 'SCHEMA_INCOMPATIBLE' }))
  await expect(openDatabase(definitions.health, 1, options())).rejects.toMatchObject({ code: 'SCHEMA_INCOMPATIBLE' })
  await expect(openKitchen(options())).rejects.toMatchObject({ code: 'SCHEMA_INCOMPATIBLE' })
  expect(await factory.databases()).toEqual(expect.arrayContaining([
    { name: 'ritmo-health', version: 20 }, { name: 'ritmo-kitchen', version: 10 },
  ]))
  await migrateHealth(factory)
  await migrateKitchen(factory)
  const [health, kitchen] = await Promise.all([openHealth(options()), openKitchen(options())])
  try {
    expect(await health.profiles.get(id)).toEqual(migrationRecords.profile)
    expect(await kitchen.dietaryPreferences.get(id)).toEqual(migrationRecords.dietary)
    expect(await health.drafts.get(id, 'personal_profile')).toEqual(migrationRecords.healthDraft)
    expect(await kitchen.drafts.get(id, 'dietary_preferences')).toEqual(migrationRecords.kitchenDraft)
  } finally {
    health.close()
    kitchen.close()
  }
})

it('revierte el primer store agregado cuando falla el segundo y reintenta sin pérdida', async () => {
  const health = await seedHealth()
  const prototype: IDBDatabase = Object.getPrototypeOf(health.db.backendDB())
  const nativeCreate = prototype.createObjectStore
  health.close()
  const failure = vi.spyOn(prototype, 'createObjectStore').mockImplementation(function (this: IDBDatabase, table, config) {
    if (table === 'operationReceipts') throw new DOMException('synthetic quota detail', 'QuotaExceededError')
    return nativeCreate.call(this, table, config)
  })
  try {
    await expect(migrateHealth(factory)).rejects.toMatchObject({
      code: 'QUOTA_EXCEEDED', message: expect.not.stringContaining('synthetic quota detail'),
    })
    expect(failure.mock.calls.map(([table]) => table)).toEqual(['operationStaging', 'operationReceipts'])
  } finally {
    failure.mockRestore()
  }
  const restored = await openDatabase(definitions.health, 1, options())
  expect([...restored.db.backendDB().objectStoreNames]).not.toContain('operationStaging')
  expect(await restored.db.table('profiles').get(migrationRecords.profile.id)).toEqual(migrationRecords.profile)
  expect(await restored.db.table('drafts').get(migrationRecords.healthDraft.id)).toEqual(migrationRecords.healthDraft)
  restored.close()
  await migrateHealth(factory)
  expect(await factory.databases()).toEqual([{ name: 'ritmo-health', version: 20 }])
})

it('informa bloqueo nativo, no modifica al liberarse y permite reintentar Kitchen', async () => {
  const previous = await seedKitchen()
  previous.close()
  const holder = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = factory.open(definitions.kitchen.name, 10)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  try {
    await expect(migrateKitchen(factory)).rejects.toMatchObject({ code: 'DATABASE_BLOCKED' })
    expect(holder.version).toBe(10)
  } finally {
    holder.close()
  }
  const reopened = await openDatabase(definitions.kitchen, 1, options())
  expect(await reopened.db.table('drafts').get(migrationRecords.kitchenDraft.id)).toEqual(migrationRecords.kitchenDraft)
  reopened.close()
  await migrateKitchen(factory)
  expect(await factory.databases()).toEqual([{ name: 'ritmo-kitchen', version: 20 }])
})

it('rechaza versiones y estructuras desconocidas, y no crea una base desde migración', async () => {
  const invalid = { name: definitions.health.name, versions: [{ version: 1, stores: { unexpected: 'id' } }] }
  const unknown = await openDatabase(invalid, 1, options())
  await unknown.db.table('unexpected').add({ id: 'preserved' })
  unknown.close()
  await expect(migrateHealth(factory)).rejects.toMatchObject({ code: 'SCHEMA_INCOMPATIBLE' })
  const restored = await openDatabase(invalid, 1, options())
  expect(await restored.db.table('unexpected').get('preserved')).toEqual({ id: 'preserved' })
  restored.close()
  await expect(migrateKitchen(factory)).rejects.toMatchObject({ code: 'SCHEMA_INCOMPATIBLE' })
  const future = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = factory.open(definitions.kitchen.name, 30)
    request.onupgradeneeded = () => { request.result.createObjectStore('future') }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  future.close()
  await expect(migrateKitchen(factory)).rejects.toMatchObject({ code: 'SCHEMA_INCOMPATIBLE' })
  await expect(openKitchen(options())).rejects.toMatchObject({ code: 'SCHEMA_INCOMPATIBLE' })
  expect(await factory.databases()).toEqual(expect.arrayContaining([
    { name: 'ritmo-health', version: 10 }, { name: 'ritmo-kitchen', version: 30 },
  ]))
})
