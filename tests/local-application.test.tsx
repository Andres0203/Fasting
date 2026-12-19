// @vitest-environment node
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { definitions, migrationRecords, openCore, openDatabase, openHealth, openKitchen, syntheticMetadata } from './fixtures/migrations'
import {
  applySyntheticHealth, applySyntheticKitchen, at, foreignProfileId, goalId, healthStage, kitchenStage, localScenario,
  measurementId, operationId, profileId, verifyLocalHealth, verifyLocalKitchen,
} from './fixtures/local-application'

let indexedDB: IDBFactory
beforeEach(() => { indexedDB = new IDBFactory() })
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })
const options = () => ({ indexedDB, IDBKeyRange })
async function healthFixture(stage = healthStage) {
  const connection = await openDatabase(definitions.health, 2, options())
  await connection.db.table('operationStaging').add(stage)
  return { ...connection, ...localScenario(stage) }
}
async function kitchenFixture(stage = kitchenStage) {
  const connection = await openDatabase(definitions.kitchen, 2, options())
  await connection.db.table('operationStaging').add(stage)
  return { ...connection, ...localScenario(stage) }
}

it('aplica cinco entidades Health en orden, conserva staging y borrador y reconoce sin escrituras', async () => {
  const { db, context, close } = await healthFixture()
  await db.table('drafts').add(migrationRecords.healthDraft)
  const prototype: IDBObjectStore = Object.getPrototypeOf(db.backendDB().transaction('profiles').objectStore('profiles'))
  const add = prototype.add
  const writes: string[] = []
  vi.spyOn(prototype, 'add').mockImplementation(function (this: IDBObjectStore, ...args) {
    writes.push(this.name)
    return add.apply(this, args)
  })
  try {
    expect(await applySyntheticHealth(db, context)).toBe('applied')
    expect(writes).toEqual(['profiles', 'goals', 'measurements', 'fastingPreferences', 'healthProfiles', 'operationReceipts'])
    await verifyLocalHealth(db, context.operation)
    const receipt = await db.table('operationReceipts').get(operationId)
    expect(receipt).toMatchObject({ profileId, appliedAt: at, fencingToken: 2,
      effects: expect.arrayContaining([{ entityType: 'goal', entityId: goalId, action: 'create', previousRevision: null, resultingRevision: 1 }]),
    })
    expect(await applySyntheticHealth(db, { ...context, appliedAt: '2026-12-19T10:00:00Z' })).toBe('already_applied')
    expect(writes).toHaveLength(6)
    expect(await db.table('operationReceipts').get(operationId)).toEqual(receipt)
    expect(await db.table('operationStaging').get(operationId)).toEqual(healthStage)
    expect(await db.table('drafts').get(migrationRecords.healthDraft.id)).toEqual(migrationRecords.healthDraft)
  } finally {
    close()
  }
})

it('aplica Kitchen con revisiones y null distinto de listas vacías, sin leer Health ni escribir Core', async () => {
  const first = await kitchenFixture()
  const core = await openCore(options())
  expect(await applySyntheticKitchen(first.db, first.context)).toBe('applied')
  await verifyLocalKitchen(first.db, first.context.operation)
  const existing = await first.db.table('dietaryPreferences').get(profileId)
  expect(existing).toMatchObject({ allergies: ['Ejemplo sintético'], intolerances: null, excludedFoods: [] })
  expect(await indexedDB.databases()).toEqual(expect.arrayContaining([
    { name: 'ritmo-core', version: 10 }, { name: 'ritmo-kitchen', version: 20 },
  ]))
  expect((await indexedDB.databases()).map(row => row.name)).not.toContain('ritmo-health')
  expect(await core.operations.listByProfile(profileId)).toEqual([])
  first.close()
  const stage = { ...kitchenStage, operationId: goalId, payload: [{
    ...kitchenStage.payload[0], action: 'update' as const, expectedRevision: 1,
    record: { ...kitchenStage.payload[0].record, revision: 2, updatedAt: '2026-12-19T09:00:00Z', intolerances: [] },
  }] }
  const second = await kitchenFixture(stage)
  try {
    expect(await applySyntheticKitchen(second.db, second.context)).toBe('applied')
    expect(await second.db.table('dietaryPreferences').get(profileId)).toEqual({
      ...existing, revision: 2, updatedAt: '2026-12-19T09:00:00Z', intolerances: [],
    })
    await expect(verifyLocalKitchen(second.db, first.context.operation)).rejects.toMatchObject({ code: 'RECOVERY_REQUIRED' })
  } finally {
    second.close()
    core.close()
  }
})

it('rechaza huérfanos, entidades ajenas y actualización de registros ausentes', async () => {
  const goal = healthStage.payload.find(change => change.entityType === 'goal')!
  const fixture = await healthFixture({ ...healthStage, payload: [goal] })
  try {
    await expect(applySyntheticHealth(fixture.db, fixture.context)).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await fixture.db.table('profiles').add(migrationRecords.profile)
    const update = { ...goal, action: 'update' as const, expectedRevision: 1, record: { ...goal.record, revision: 2 } }
    const stage = { ...fixture.stage, payload: [update] }
    const { context } = localScenario(stage)
    await fixture.db.table('operationStaging').put(stage)
    await expect(applySyntheticHealth(fixture.db, context)).rejects.toMatchObject({ code: 'NOT_FOUND' })
    const foreign = { ...goal.record, profileId: foreignProfileId }
    await fixture.db.table('goals').add(foreign)
    await expect(applySyntheticHealth(fixture.db, context)).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(await fixture.db.table('goals').get(goalId)).toEqual(foreign)
    expect(await fixture.db.table('operationReceipts').count()).toBe(0)
  } finally {
    fixture.close()
  }
})

it('conserva createdAt original, usa updatedAt preparado y rechaza revisiones obsoletas y metadatos distintos', async () => {
  const profile = healthStage.payload.find(change => change.entityType === 'profile')!
  const stage = { ...healthStage, payload: [{
    ...profile, action: 'update' as const, expectedRevision: 1,
    record: { ...profile.record, id: profileId, revision: 2, displayName: 'Actualizado' },
  }] }
  const { db, context, close } = await healthFixture(stage)
  await db.table('profiles').add({ ...migrationRecords.profile, revision: 2 })
  try {
    await expect(applySyntheticHealth(db, context)).rejects.toMatchObject({ code: 'CONFLICT' })
    await db.table('profiles').put(migrationRecords.profile)
    const mismatched = { ...stage, payload: [{
      ...stage.payload[0], record: { ...stage.payload[0].record, createdAt: '2026-12-19T09:00:00Z' },
    }] }
    await db.table('operationStaging').put(mismatched)
    await expect(applySyntheticHealth(db, context)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
    await db.table('operationStaging').put(stage)
    expect(await applySyntheticHealth(db, context)).toBe('applied')
    expect(await db.table('profiles').get(profileId)).toMatchObject({
      revision: 2, displayName: 'Actualizado', createdAt: syntheticMetadata.createdAt, updatedAt: at,
    })
  } finally {
    close()
  }
})

it.each([
  ['goals', 'UnknownError', 'TRANSACTION_FAILED'],
  ['operationReceipts', 'QuotaExceededError', 'QUOTA_EXCEEDED'],
] as const)('revierte todos los efectos al fallar %s', async (failedTable, nativeError, code) => {
  const { db, context, close } = await healthFixture()
  const prototype: IDBObjectStore = Object.getPrototypeOf(db.backendDB().transaction('profiles').objectStore('profiles'))
  const original = prototype.add
  const writes: string[] = []
  const spy = vi.spyOn(prototype, 'add').mockImplementation(function (this: IDBObjectStore, ...args) {
    writes.push(this.name)
    if (this.name === failedTable) throw new DOMException('Private synthetic data', nativeError)
    return original.apply(this, args)
  })
  try {
    await expect(applySyntheticHealth(db, context)).rejects.toMatchObject({
      code, message: expect.not.stringContaining('Private synthetic data'),
    })
    expect(writes[0]).toBe('profiles')
    expect(writes.at(-1)).toBe(failedTable)
    for (const name of ['profiles', 'goals', 'measurements', 'fastingPreferences', 'healthProfiles', 'operationReceipts']) {
      expect(await db.table(name).count()).toBe(0)
    }
    expect(await db.table('operationStaging').get(operationId)).toEqual(healthStage)
    spy.mockRestore()
    expect(await applySyntheticHealth(db, context)).toBe('applied')
  } finally {
    close()
  }
})

it('distingue evidencia de autoridad, bloquea token futuro u obsoleto y conserva recibos anteriores', async () => {
  const { db, context, close } = await kitchenFixture()
  try {
    await expect(applySyntheticKitchen(db, { ...context, fencingToken: 1 })).rejects.toMatchObject({ code: 'CONFLICT' })
    await expect(applySyntheticKitchen(db, { ...context, fencingToken: 3 })).rejects.toMatchObject({ code: 'CONFLICT' })
    const invalid = { ...context, mode: 'production' as const }
    // @ts-expect-error Solo se admite el marcador sintético.
    await expect(applySyntheticKitchen(db, invalid)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
    expect(await db.table('dietaryPreferences').count()).toBe(0)
    expect(await applySyntheticKitchen(db, context)).toBe('applied')
    expect(await applySyntheticKitchen(db, {
      ...context, operation: { ...context.operation, fencingToken: 3 },
    })).toBe('already_applied')
    const status = await db.table('operationReceipts').get(operationId)
    expect(status).toMatchObject({ fencingToken: 2 })
    await expect(applySyntheticKitchen(db, { ...context, fencingToken: 1, operation: { ...context.operation, fencingToken: 1 } }))
      .rejects.toMatchObject({ code: 'RECOVERY_REQUIRED' })
  } finally {
    close()
  }
})

it.each(['onboarding_step_save', 'onboarding_complete'] as const)('deja sin primera escritura %s', async operationType => {
  const { db, context, close } = await healthFixture({ ...healthStage, operationType })
  try {
    await expect(applySyntheticHealth(db, context)).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(await db.table('profiles').count()).toBe(0)
    expect(await db.table('operationReceipts').count()).toBe(0)
  } finally {
    close()
  }
})

it('V3 rechaza efecto desaparecido, ajeno, inferior, superior sin evidencia o contradictorio al mismo nivel', async () => {
  const { db, context, close } = await healthFixture()
  expect(await applySyntheticHealth(db, context)).toBe('applied')
  const table = db.table('measurements')
  const preserved = await table.get(measurementId)
  try {
    for (const delta of [{ profileId: foreignProfileId }, { revision: 0 }, { revision: 2 }, { value: 73 }, { updatedAt: 'bad' }]) {
      await table.put({ ...preserved, ...delta })
      await expect(verifyLocalHealth(db, context.operation)).rejects.toMatchObject({ code: 'RECOVERY_REQUIRED' })
    }
    await table.delete(measurementId)
    await expect(applySyntheticHealth(db, context)).rejects.toMatchObject({ code: 'RECOVERY_REQUIRED' })
    expect(await db.table('operationReceipts').count()).toBe(1)
    expect(await table.count()).toBe(0)
  } finally {
    close()
  }
})

it('si falla V3 tras commit conserva efectos y evidencia, y la reapertura reconoce sin repetir', async () => {
  const { db, context, close } = await kitchenFixture()
  const prototype: IDBObjectStore = Object.getPrototypeOf(db.backendDB().transaction('dietaryPreferences').objectStore('dietaryPreferences'))
  const get = prototype.get
  const fault = vi.spyOn(prototype, 'get').mockImplementation(function (this: IDBObjectStore, key) {
    if (this.name === 'dietaryPreferences' && this.transaction.mode === 'readonly') {
      throw new DOMException('Synthetic interrupted evidence', 'UnknownError')
    }
    return get.call(this, key)
  })
  await expect(applySyntheticKitchen(db, context)).rejects.toMatchObject({ code: 'RECOVERY_REQUIRED' })
  fault.mockRestore()
  const receipt = await db.table('operationReceipts').get(operationId)
  expect(receipt).toBeDefined()
  expect(await db.table('dietaryPreferences').count()).toBe(1)
  close()
  const reopened = await openDatabase(definitions.kitchen, 2, options())
  try {
    expect(await applySyntheticKitchen(reopened.db, context)).toBe('already_applied')
    expect(await reopened.db.table('operationReceipts').get(operationId)).toEqual(receipt)
  } finally {
    reopened.close()
  }
})

it('relee staging tras el hash y bloquea modificaciones o recibos contradictorios', async () => {
  const { db, context, close } = await healthFixture()
  const real = crypto.subtle
  const staged = db.table('operationStaging')
  const digest = vi.fn(async (algorithm: AlgorithmIdentifier, data: BufferSource) => {
    await staged.put({ ...healthStage, createdAt: '2026-12-19T10:00:00Z' })
    return real.digest(algorithm, data)
  })
  vi.stubGlobal('crypto', { subtle: { digest } })
  try {
    await expect(applySyntheticHealth(db, context)).rejects.toMatchObject({ code: 'RECOVERY_REQUIRED' })
    expect(await db.table('profiles').count()).toBe(0)
    vi.unstubAllGlobals()
    await staged.put(healthStage)
    expect(await applySyntheticHealth(db, context)).toBe('applied')
    const receipt = await db.table('operationReceipts').get(operationId)
    await db.table('operationReceipts').put({ ...receipt, stagingHash: '0'.repeat(64) })
    await expect(applySyntheticHealth(db, context)).rejects.toMatchObject({ code: 'RECOVERY_REQUIRED' })
    expect(await db.table('profiles').count()).toBe(1)
    expect(await db.table('operationReceipts').count()).toBe(1)
  } finally {
    close()
  }
})

it('serializa pestañas y rechaza una segunda creación con otro ID de operación', async () => {
  const first = await healthFixture()
  const second = await openDatabase(definitions.health, 2, options())
  try {
    const results = await Promise.all([
      applySyntheticHealth(first.db, first.context),
      applySyntheticHealth(second.db, first.context),
    ])
    expect(results.sort()).toEqual(['already_applied', 'applied'])
    const other = { ...healthStage, operationId: foreignProfileId }
    await second.db.table('operationStaging').add(other)
    await expect(applySyntheticHealth(second.db, localScenario(other).context)).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(await second.db.table('operationReceipts').count()).toBe(1)
    const health = await openHealth(options())
    const kitchen = await openKitchen(options())
    expect(await kitchen.operationReceipts.listByProfile(profileId)).toEqual([])
    expect(await health.operationReceipts.listByProfile(profileId)).toHaveLength(1)
    health.close()
    kitchen.close()
  } finally {
    first.close()
    second.close()
  }
})
