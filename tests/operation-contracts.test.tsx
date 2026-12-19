// @vitest-environment node
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { expect, it } from 'vitest'
import { operationSchema } from '../apps/fasting/src/data/schemas/operations/operation'
import { coreStagingSchema, healthStagingSchema, kitchenStagingSchema } from '../apps/fasting/src/data/schemas/operations/staging'
import { coreReceiptSchema, healthReceiptSchema, kitchenReceiptSchema } from '../apps/fasting/src/data/schemas/operations/receipts'
import { openCore, openHealth, openKitchen, openDatabase, definitions, migrationRecords } from './fixtures/migrations'

const profileId = migrationRecords.profile.id
const other = '44444444-4444-4444-8444-444444444444'
const operationId = '33333333-3333-4333-8333-333333333333'
const at = '2026-12-18T08:00:00.123400Z'
const envelope = { operationId, profileId, operationType: 'profile_update', schemaVersion: 1 } as const
const source = { id: migrationRecords.healthDraft.id, revision: 1 }
const profileChange = {
  entityType: 'profile', entityId: profileId, action: 'create', expectedRevision: null, record: migrationRecords.profile,
} as const
const dietaryChange = {
  entityType: 'dietary_preference', entityId: profileId, action: 'create', expectedRevision: null, record: migrationRecords.dietary,
} as const
const healthStaging = { ...envelope, domain: 'health', sourceDrafts: [source], payload: [profileChange], createdAt: at }
const kitchenStaging = { ...envelope, domain: 'kitchen', sourceDrafts: [], payload: [dietaryChange], createdAt: at }
const hash = 'ab'.repeat(32)
const profileEffect = { entityType: 'profile', entityId: profileId, action: 'create', previousRevision: null, resultingRevision: 1 }
const healthReceipt = { ...envelope, domain: 'health', stagingHash: hash, fencingToken: 1, effects: [profileEffect], appliedAt: at }
const routine = {
  entityType: 'routine_preference', entityId: profileId, action: 'create', expectedRevision: null,
  record: { profileId, routineType: null, usualWakeTime: null, usualSleepTime: null, usualMealCount: 3,
    createdAt: at, updatedAt: at, revision: 1 },
}
const coreStaging = { ...envelope, domain: 'core', sourceDrafts: [source], payload: [routine], createdAt: at }
const operation = {
  id: operationId, profileId, type: envelope.operationType, status: 'pending', schemaVersion: 1, revision: 1,
  steps: { health: 'not_required', kitchen: 'not_required', core: 'prepared' },
  intent: { health: null, kitchen: null, core: {
    sourceDrafts: [source], targets: [{ entityType: routine.entityType, entityId: profileId, action: 'create', expectedRevision: null }],
  } },
  attemptCount: 0, lastErrorCode: null, ownerId: null, leaseExpiresAt: null, fencingToken: 0, terminationReason: null,
  createdAt: at, updatedAt: at, completedAt: null, coreStaging, coreReceipt: null,
}

it('valida definitivos completos e identidad, dominio, acción y revisiones en staging', () => {
  expect(healthStagingSchema.parse(healthStaging)).toMatchObject({
    createdAt: '2026-12-18T08:00:00.1234Z',
    payload: [{ record: { createdAt: '2026-12-18T08:00:00Z' } }],
  })
  expect(kitchenStagingSchema.safeParse(kitchenStaging).success).toBe(true)
  expect(coreStagingSchema.safeParse(coreStaging).success).toBe(true)
  for (const patch of [
    { domain: 'core' }, { schemaVersion: 2 }, { payload: [dietaryChange] }, { sourceDrafts: [source, source] },
    { payload: [profileChange, profileChange] },
    { payload: [{ ...profileChange, entityId: other }] },
    { payload: [{ ...profileChange, record: { id: profileId } }] },
    { payload: [{ ...profileChange, expectedRevision: 1 }] },
  ]) expect(healthStagingSchema.safeParse({ ...healthStaging, ...patch }).success).toBe(false)
  expect(coreStagingSchema.safeParse({ ...coreStaging, payload: [dietaryChange] }).success).toBe(false)
  expect(coreStagingSchema.safeParse({ ...coreStaging, payload: [{ ...routine, entityType: 'consent' }] }).success).toBe(false)
  expect(coreStagingSchema.safeParse({ ...coreStaging, payload: [{ ...routine, record: { ...routine.record, metricsHidden: true } }] }).success)
    .toBe(false)
})

it('valida comprobantes por dominio, claves estructuradas, sucesión de revisión y privacidad', () => {
  expect(healthReceiptSchema.parse(healthReceipt).appliedAt).toBe('2026-12-18T08:00:00.1234Z')
  const dietary = { ...profileEffect, entityType: 'dietary_preference' }
  expect(kitchenReceiptSchema.safeParse({ ...healthReceipt, domain: 'kitchen', effects: [dietary] }).success).toBe(true)
  const consent = { entityType: 'consent', entityId: { profileId, consentKey: 'sync.health' },
    action: 'update', previousRevision: 2, resultingRevision: 3 }
  const core = { ...healthReceipt, domain: 'core', effects: [consent] }
  expect(coreReceiptSchema.safeParse(core).success).toBe(true)
  expect(coreReceiptSchema.safeParse({ ...core, effects: [{ ...consent, entityId: [profileId, 'sync.health'] }] }).success).toBe(false)
  expect(coreReceiptSchema.safeParse({ ...core, effects: [{ ...consent, entityId: { ...consent.entityId, profileId: other } }] }).success)
    .toBe(false)
  for (const patch of [
    { stagingHash: hash.toUpperCase() }, { fencingToken: 0 }, { effects: [profileEffect, profileEffect] },
    { effects: [{ ...profileEffect, resultingRevision: 2 }] },
    { effects: [{ ...profileEffect, action: 'update', previousRevision: 2, resultingRevision: 4 }] },
    { effects: [{ ...profileEffect, value: 'synthetic forbidden' }] },
  ]) expect(healthReceiptSchema.safeParse({ ...healthReceipt, ...patch }).success).toBe(false)
})

it('comprueba coherencia de operación, intención, estados y metadatos propios de Core', () => {
  expect(operationSchema.safeParse(operation).success).toBe(true)
  const cancelled = { ...operation, status: 'failed', terminationReason: 'cancelled' }
  expect(operationSchema.safeParse(cancelled).success).toBe(true)
  for (const patch of [
    { type: 'foreign' }, { profileId: other }, { status: 'completed' }, { ownerId: other },
    { steps: { ...operation.steps, kitchen: 'pending' } }, { terminationReason: 'error' },
    { coreStaging: { ...coreStaging, operationId: other } },
    { coreStaging: { ...coreStaging, operationType: 'onboarding_complete' } },
    { coreStaging: { ...coreStaging, sourceDrafts: [{ ...source, revision: 2 }] } },
    { healthHash: hash }, { payload: { medical: 'secret' } },
  ]) expect(operationSchema.safeParse({ ...operation, ...patch }).success).toBe(false)
  expect(operationSchema.safeParse({ ...cancelled, steps: { ...operation.steps, core: 'applied' } }).success).toBe(false)
  expect(operationSchema.safeParse({
    ...operation, status: 'failed', terminationReason: 'error', lastErrorCode: 'QUOTA_EXCEEDED',
    steps: { ...operation.steps, core: 'applied' },
  }).success).toBe(false)
  const coreReceipt = { ...healthReceipt, domain: 'core', effects: [{ ...profileEffect, entityType: 'routine_preference' }] }
  expect(operationSchema.safeParse({
    ...operation, status: 'completed', completedAt: at, steps: { ...operation.steps, core: 'verified' },
    coreStaging: null, coreReceipt, fencingToken: 2,
  }).success).toBe(true)
})

it('inspecciona las cinco tablas de solo lectura con conteos y conserva filas inválidas e incompatibles', async () => {
  const options = { indexedDB: new IDBFactory(), IDBKeyRange }
  const [core, health, kitchen] = await Promise.all([openCore(options), openHealth(options), openKitchen(options)])
  const raw = await Promise.all([
    openDatabase(definitions.core, 1, options), openDatabase(definitions.health, 2, options), openDatabase(definitions.kitchen, 2, options),
  ])
  const records = [
    { index: 0, table: 'operations', row: operation },
    { index: 1, table: 'operationStaging', row: healthStaging },
    { index: 1, table: 'operationReceipts', row: healthReceipt },
    { index: 2, table: 'operationStaging', row: kitchenStaging },
    { index: 2, table: 'operationReceipts', row: {
      ...healthReceipt, domain: 'kitchen', effects: [{ ...profileEffect, entityType: 'dietary_preference' }],
    } },
  ]
  try {
    for (const { index, table, row } of records) {
      const store = raw[index].db.table(table)
      const incompatible = { ...row, id: other, operationId: other, schemaVersion: 2 }
      const corrupt = { id: source.id, operationId: source.id, schemaVersion: 1 }
      await store.bulkAdd([row, incompatible, corrupt])
      const report = await [core, health, kitchen][index].checkIntegrity()
      expect(report).toContainEqual({ table, checked: 3, invalid: 2 })
      expect(await store.toArray()).toEqual(expect.arrayContaining([row, incompatible, corrupt]))
    }
  } finally {
    for (const connection of [...raw, core, health, kitchen]) connection.close()
  }
})
