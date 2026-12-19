// @vitest-environment node
import { IDBFactory, IDBKeyRange, IDBVersionChangeEvent } from 'fake-indexeddb'
import { beforeEach, expect, it, vi } from 'vitest'
import { migrateDatabase, migrationFixture, openDatabase, originalRow } from './fixtures/migrations'

const name = 'synthetic-migrations'
let factory: IDBFactory
const options = () => ({ indexedDB: factory, IDBKeyRange })

beforeEach(() => { factory = new IDBFactory() })

async function seed() {
  const connection = await openDatabase(migrationFixture(name), 1, options())
  try {
    await connection.db.table('entries').add(originalRow)
  } finally {
    connection.close()
  }
}

async function snapshot(version: number) {
  const connection = await openDatabase(migrationFixture(name), version, options())
  try {
    return {
      rows: await connection.db.table('entries').toArray(),
      stores: [...connection.db.backendDB().objectStoreNames],
      indexes: [...connection.db.backendDB().transaction('entries').objectStore('entries').indexNames],
      history: version > 1 ? await connection.db.table('history').toArray() : [],
    }
  } finally {
    connection.close()
  }
}

it('exige migración explícita y conserva datos de 1 a 2', async () => {
  await seed()
  const definition = migrationFixture(name)
  await expect(openDatabase(definition, 2, options())).rejects.toMatchObject({ code: 'SCHEMA_INCOMPATIBLE' })
  expect(await snapshot(1)).toEqual({ rows: [originalRow], stores: ['entries'], indexes: [], history: [] })
  await migrateDatabase(definition, 2, factory)
  expect(await snapshot(2)).toEqual({
    rows: [{ ...originalRow, stage: 2 }], stores: ['entries', 'history'], indexes: ['label'], history: [{ id: 'v2' }],
  })
})

it('ejecuta todos los pasos de 1 a 3, cierra el cliente previo y reintenta sin duplicar', async () => {
  await seed()
  const definition = migrationFixture(name)
  const previous = await openDatabase(definition, 1, options())
  await migrateDatabase(definition, 3, factory)
  expect(() => previous.check()).toThrow(expect.objectContaining({ code: 'SCHEMA_INCOMPATIBLE' }))
  expect(previous.db.isOpen()).toBe(false)
  await migrateDatabase(definition, 3, factory)
  expect(await snapshot(3)).toEqual({
    rows: [{ ...originalRow, stage: 3 }], stores: ['entries', 'history'], indexes: ['label', 'stage'],
    history: [{ id: 'v2' }, { id: 'v3' }],
  })
  await expect(migrateDatabase(definition, 2, factory)).rejects.toMatchObject({ code: 'SCHEMA_INCOMPATIBLE' })
  await expect(openDatabase(definition, 1, options())).rejects.toMatchObject({ code: 'SCHEMA_INCOMPATIBLE' })
  expect(await factory.databases()).toEqual([{ name, version: 30 }])
})

it.each([
  ['UnknownError', 'TRANSACTION_FAILED'],
  ['QuotaExceededError', 'QUOTA_EXCEEDED'],
] as const)('revierte esquema y datos tras %s y permite un reintento limpio', async (fault, code) => {
  await seed()
  const before = await snapshot(1)
  await expect(migrateDatabase(migrationFixture(name, fault), 3, factory)).rejects
    .toMatchObject({ code, message: expect.not.stringContaining('synthetic migration detail') })
  expect(await factory.databases()).toEqual([{ name, version: 10 }])
  expect(await snapshot(1)).toEqual(before)
  await migrateDatabase(migrationFixture(name), 3, factory)
  expect((await snapshot(3)).history).toEqual([{ id: 'v2' }, { id: 'v3' }])
})

it('rechaza una estructura de origen desconocida antes de invocar la transformación', async () => {
  const definition = migrationFixture(name)
  const unknown = { ...definition, versions: [{ version: 1, stores: { entries: 'id,label' } }] }
  const connection = await openDatabase(unknown, 1, options())
  await connection.db.table('entries').add(originalRow)
  connection.close()
  const transform = vi.fn(function* () {})
  const target = { ...definition, versions: [definition.versions[0], { ...definition.versions[1], transform }] }
  await expect(migrateDatabase(target, 2, factory)).rejects.toMatchObject({ code: 'SCHEMA_INCOMPATIBLE' })
  expect(transform).not.toHaveBeenCalled()
  const preserved = await openDatabase(unknown, 1, options())
  try {
    expect(await preserved.db.table('entries').toArray()).toEqual([originalRow])
  } finally {
    preserved.close()
  }
})

it('cancela una migración bloqueada incluso cuando se libera la conexión', async () => {
  await seed()
  const holder = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = factory.open(name)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  try {
    await expect(migrateDatabase(migrationFixture(name), 3, factory)).rejects.toMatchObject({ code: 'DATABASE_BLOCKED' })
  } finally {
    holder.close()
  }
  expect((await snapshot(1)).rows).toEqual([originalRow])
  await migrateDatabase(migrationFixture(name), 3, factory)
  expect((await snapshot(3)).history).toHaveLength(2)
})

it('no crea la base al migrar una ausente ni acepta versiones declaradas con saltos', async () => {
  const definition = migrationFixture(name)
  await expect(migrateDatabase(definition, 2, factory)).rejects.toMatchObject({ code: 'SCHEMA_INCOMPATIBLE' })
  await expect(migrateDatabase({ ...definition, versions: [definition.versions[0], definition.versions[2]] }, 3, factory))
    .rejects.toMatchObject({ code: 'SCHEMA_INCOMPATIBLE' })
  expect(await factory.databases()).toEqual([])
})

it('rechaza un destino que omite una tabla existente sin eliminarla', async () => {
  await seed()
  const definition = migrationFixture(name)
  const invalid = { ...definition, versions: [definition.versions[0], { version: 2, stores: { other: 'id' } }] }
  await expect(migrateDatabase(invalid, 2, factory)).rejects.toMatchObject({ code: 'SCHEMA_INCOMPATIBLE' })
  expect((await snapshot(1)).rows).toEqual([originalRow])
  expect(await factory.databases()).toEqual([{ name, version: 10 }])
})

it('resuelve el rechazo desde abort aunque no se entregue error de la apertura', async () => {
  await seed()
  const open = factory.open.bind(factory)
  vi.spyOn(factory, 'open').mockImplementationOnce((database, version) => {
    const request = open(database, version)
    request.addEventListener('error', event => event.stopImmediatePropagation())
    return request
  })
  await expect(migrateDatabase(migrationFixture(name, 'abort'), 3, factory)).rejects
    .toMatchObject({ code: 'TRANSACTION_FAILED' })
  expect(await snapshot(1)).toEqual({ rows: [originalRow], stores: ['entries'], indexes: [], history: [] })
})

it('conserva el primer error de escritura cuando le siguen abort y error de apertura', async () => {
  await seed()
  const definition = migrationFixture(name)
  const conflict = {
    ...definition.versions[1],
    *transform(tx: IDBTransaction) {
      yield tx.objectStore('entries').put({ ...originalRow, stage: 2 })
      yield tx.objectStore('entries').add(originalRow)
    },
  }
  await expect(migrateDatabase({ ...definition, versions: [definition.versions[0], conflict] }, 2, factory)).rejects
    .toMatchObject({ code: 'CONFLICT' })
  expect((await snapshot(1)).rows).toEqual([originalRow])
})

it('cierra un success tardío tras blocked sin validar ni modificar la base', async () => {
  await seed()
  const before = await snapshot(1)
  const open = factory.open.bind(factory)
  const closed = vi.fn()
  vi.spyOn(factory, 'open').mockImplementationOnce((database, version) => {
    const request = open(database, version)
    // Inject the defensive sequence on an open that reaches success without upgrading.
    request.addEventListener('success', () => {
      const db = request.result
      const close = db.close.bind(db)
      db.close = () => { closed(); close() }
      request.onblocked?.call(request, new IDBVersionChangeEvent('blocked'))
    }, { once: true })
    return request
  })
  await expect(migrateDatabase(migrationFixture(name), 1, factory)).rejects
    .toMatchObject({ code: 'DATABASE_BLOCKED' })
  expect(closed).toHaveBeenCalledTimes(1)
  expect(await snapshot(1)).toEqual(before)
})
