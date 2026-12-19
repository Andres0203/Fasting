// @vitest-environment node
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import Dexie from 'dexie'
import {
  canonicalJson, definitions, insertReceiptInTransaction, openCore, openDatabase, openHealth, openKitchen,
  migrationRecords, operationInput, prepareCoreInput, prepareHealthInput, sha256,
} from './fixtures/migrations'

let factory: IDBFactory
let tick: string
const options = () => ({ indexedDB: factory, IDBKeyRange, now: () => new Date(tick) })
const id = operationInput.id
const profileId = operationInput.profileId
const other = '44444444-4444-4444-8444-444444444444'
beforeEach(() => { factory = new IDBFactory(); tick = '2026-12-18T09:00:00Z' })
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

it('crea operaciones pendientes, consulta y limita CAS a lastErrorCode', async () => {
  const core = await openCore(options())
  const op = await core.operations.create(operationInput)
  expect(op).toMatchObject({
    revision: 1, status: 'pending', attemptCount: 0, fencingToken: 0, ownerId: null, leaseExpiresAt: null,
    lastErrorCode: null, completedAt: null, terminationReason: null, coreStaging: null, coreReceipt: null,
    steps: { health: 'pending', kitchen: 'not_required', core: 'pending' },
  })
  expect(await core.operations.get(id)).toEqual(op)
  expect(await core.operations.listByProfile(other)).toEqual([])
  expect(await core.operations.listByProfile(profileId)).toEqual([op])
  expect(await core.operations.listByStatus('pending')).toEqual([op])
  await expect(core.operations.create(operationInput)).rejects.toMatchObject({ code: 'CONFLICT' })
  await expect(core.operations.get(other)).rejects.toMatchObject({ code: 'NOT_FOUND' })
  await expect(core.operations.updateExecution(other, 1, { lastErrorCode: null })).rejects.toMatchObject({ code: 'NOT_FOUND' })
  for (const patch of [{ status: 'completed' }, { intent: op.intent }, { fencingToken: 1 }, { ownerId: other },
    { steps: op.steps }, { completedAt: tick }, { revision: 2 }, { attemptCount: 1 }, { coreReceipt: null },
    { stagingHash: 'secret' }]) {
    await expect(core.operations.updateExecution(id, 1, { lastErrorCode: null, ...patch }))
      .rejects.toMatchObject({ code: 'VALIDATION_ERROR', message: expect.not.stringContaining('secret') })
  }
  tick = '2026-12-18T10:00:00Z'
  const changed = await core.operations.updateExecution(id, 1, { lastErrorCode: 'QUOTA_EXCEEDED' })
  expect(changed).toEqual({ ...op, revision: 2, lastErrorCode: 'QUOTA_EXCEEDED', updatedAt: tick })
  await expect(core.operations.updateExecution(id, 1, { lastErrorCode: null })).rejects.toMatchObject({ code: 'CONFLICT' })
  core.close()
})

it('valida versiones y corrupción en lecturas indexadas y por perfil sin alterar las filas', async () => {
  const core = await openCore(options())
  const raw = await openDatabase(definitions.core, 1, options())
  const op = await core.operations.create(operationInput)
  const table = raw.db.table('operations')
  const future = { ...op, schemaVersion: 2 }
  await table.put(future)
  await expect(core.operations.listByStatus('pending')).rejects.toMatchObject({ code: 'SCHEMA_INCOMPATIBLE' })
  await expect(core.operations.create(operationInput)).rejects.toMatchObject({ code: 'SCHEMA_INCOMPATIBLE' })
  expect(await table.get(id)).toEqual(future)
  const corrupt = { ...op, revision: 'bad', healthPayload: 'synthetic secret' }
  await table.put(corrupt)
  await expect(core.operations.listByProfile(profileId)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
  await expect(core.operations.updateExecution(id, 1, { lastErrorCode: null })).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
  expect(await core.checkIntegrity()).toContainEqual({ table: 'operations', checked: 1, invalid: 1 })
  expect(await table.get(id)).toEqual(corrupt)
  core.close()
  raw.close()
})

it('prepara staging por dominio con exclusión, idempotencia exacta y cotejo de fuentes', async () => {
  const [core, health, second, kitchen] = await Promise.all([
    openCore(options()), openHealth(options()), openHealth(options()), openKitchen(options()),
  ])
  const op = await core.operations.create(operationInput)
  const draft = await health.drafts.create({
    id: prepareHealthInput.sourceDrafts[0].id, profileId, formKey: 'personal_profile',
    baseRevisions: { profile: null }, payload: { displayName: 'Draft' },
  })
  const [saved, replay] = await Promise.all([
    health.operationStaging.prepare(op, prepareHealthInput),
    second.operationStaging.prepare(op, prepareHealthInput),
  ])
  expect(saved).toEqual(replay)
  tick = '2026-12-18T11:00:00Z'
  expect(await second.operationStaging.prepare(op, prepareHealthInput)).toEqual(saved)
  expect(await health.operationStaging.listByProfile(profileId)).toEqual([saved])
  expect(await kitchen.operationStaging.listByProfile(profileId)).toEqual([])
  expect(await core.operations.get(id)).toEqual(op)
  await health.drafts.update(draft, {
    id: draft.id, profileId, formKey: 'personal_profile',
    baseRevisions: draft.baseRevisions, payload: { displayName: 'Edited draft' },
  })
  await health.operationStaging.verify(op)
  await expect(health.operationStaging.prepare(op, { ...prepareHealthInput, sourceDrafts: [] }))
    .rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
  // @ts-expect-error Health cannot stage a Kitchen record.
  await expect(health.operationStaging.prepare(op, { ...prepareHealthInput, domain: 'kitchen' }))
    .rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
  await expect(health.operationStaging.prepare(op, { ...prepareHealthInput, profileId: other }))
    .rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
  const payload = prepareHealthInput.payload.map(change => ({
    ...change, record: { ...change.record, displayName: 'Distinct synthetic text' },
  }))
  await expect(second.operationStaging.prepare(op, { ...prepareHealthInput, payload })).rejects.toMatchObject({ code: 'CONFLICT' })
  await expect(health.operationStaging.verify({
    ...op, intent: { ...op.intent, health: { ...op.intent.health!, sourceDrafts: [] } },
  })).rejects.toMatchObject({ code: 'RECOVERY_REQUIRED' })
  expect(await second.operationStaging.get(id)).toEqual(saved)
  for (const conn of [core, health, second, kitchen]) conn.close()
})

it('guarda Core y revisión atómicamente y preserva estado ante fallo de almacenamiento', async () => {
  const core = await openCore(options())
  const otherCore = await openCore(options())
  const op = await core.operations.create(operationInput)
  const raw = await openDatabase(definitions.core, 1, options())
  const prototype: IDBObjectStore = Object.getPrototypeOf(raw.db.backendDB().transaction('operations').objectStore('operations'))
  const write = vi.spyOn(prototype, 'put').mockImplementationOnce(() => {
    throw new DOMException('synthetic private detail', 'QuotaExceededError')
  })
  await expect(core.operationStaging.prepare(1, prepareCoreInput)).rejects.toMatchObject({
    code: 'QUOTA_EXCEEDED', message: expect.not.stringContaining('synthetic private detail'),
  })
  write.mockRestore()
  expect(await core.operations.get(id)).toEqual(op)
  const [first, repeat] = await Promise.all([
    core.operationStaging.prepare(1, prepareCoreInput), otherCore.operationStaging.prepare(1, prepareCoreInput),
  ])
  expect(repeat).toEqual(first)
  expect(await core.operations.get(id)).toMatchObject({ revision: 2, coreStaging: first, steps: { core: 'prepared' } })
  expect(await core.operationStaging.listByProfile(profileId)).toEqual([first])
  await expect(core.preferences.get(profileId)).rejects.toMatchObject({ code: 'NOT_FOUND' })
  await core.operationStaging.verify(id)
  const invalid = { ...prepareCoreInput, payload: [{ ...prepareCoreInput.payload[0], entityType: 'consent' as const }] }
  // @ts-expect-error Consent staging is held for review.
  await expect(core.operationStaging.prepare(2, invalid)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
  expect(await core.operationReceipts.listByProfile(profileId)).toEqual([])
  raw.close()
  core.close()
  otherCore.close()
})

it('preserva staging incompatible y corrupto en consultas, prepare e inspección', async () => {
  const core = await openCore(options())
  const health = await openHealth(options())
  const raw = await openDatabase(definitions.health, 2, options())
  const op = await core.operations.create(operationInput)
  const staged = await health.operationStaging.prepare(op, prepareHealthInput)
  const table = raw.db.table('operationStaging')
  const version = { ...staged, schemaVersion: 2 }
  await table.put(version)
  await expect(health.operationStaging.get(id)).rejects.toMatchObject({ code: 'SCHEMA_INCOMPATIBLE' })
  await expect(health.operationStaging.prepare(op, prepareHealthInput)).rejects.toMatchObject({ code: 'SCHEMA_INCOMPATIBLE' })
  expect(await table.get(id)).toEqual(version)
  const corrupt = { ...staged, payload: [] }
  await table.put(corrupt)
  await expect(health.operationStaging.listByProfile(profileId)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
  expect(await health.checkIntegrity()).toContainEqual({ table: 'operationStaging', checked: 1, invalid: 1 })
  expect(await table.get(id)).toEqual(corrupt)
  for (const conn of [core, health, raw]) conn.close()
})

it('verifica V1/V2 de recibos, token anterior y relectura exacta sin crypto en la transacción', async () => {
  const core = await openCore(options())
  const wrote = await core.operations.create(operationInput)
  const health = await openHealth(options())
  const raw = await openDatabase(definitions.health, 2, options())
  const staged = await health.operationStaging.prepare(wrote, prepareHealthInput)
  const table = raw.db.table('operationReceipts')
  const receipt = {
    operationId: id, profileId, operationType: wrote.type, schemaVersion: 1, domain: 'health',
    stagingHash: await sha256(canonicalJson(staged)), fencingToken: 1, appliedAt: tick,
    effects: [{ entityType: 'profile', entityId: profileId, action: 'create', previousRevision: null, resultingRevision: 1 }],
  } as const
  const input = { ...receipt, effects: [...receipt.effects] }
  const insert = () => raw.db.transaction('rw', table, tx => insertReceiptInTransaction(tx, input))
  await expect(raw.db.transaction('rw', table, async tx => {
    await insertReceiptInTransaction(tx, input)
    throw new Error('synthetic rollback')
  })).rejects.toThrow('synthetic rollback')
  await expect(health.operationReceipts.get(id)).rejects.toMatchObject({ code: 'NOT_FOUND' })
  const confirmed = await insert()
  expect(await insert()).toEqual(confirmed)
  expect(await health.operationReceipts.listByProfile(profileId)).toEqual([confirmed])
  expect(Object.keys(health.operationReceipts).sort()).toEqual(['get', 'listByProfile', 'verify'])
  const validContext = { ...wrote, fencingToken: 2 }
  await health.operationReceipts.verify(validContext)
  await expect(health.operationReceipts.verify(wrote)).rejects.toMatchObject({ code: 'RECOVERY_REQUIRED' })
  await expect(raw.db.transaction('rw', table, tx => insertReceiptInTransaction(tx, { ...input, fencingToken: 2 })))
    .rejects.toMatchObject({ code: 'RECOVERY_REQUIRED' })

  const nativeSubtle = crypto.subtle
  const digest = vi.fn(async (algorithm: AlgorithmIdentifier, bytes: BufferSource) => {
    expect(Dexie.currentTransaction).toBeNull()
    await table.put({ ...confirmed, appliedAt: '2026-12-18T12:00:00Z' })
    return nativeSubtle.digest(algorithm, bytes)
  })
  vi.stubGlobal('crypto', { subtle: { digest } })
  await expect(health.operationReceipts.verify(validContext)).rejects.toMatchObject({ code: 'RECOVERY_REQUIRED' })
  expect(digest).toHaveBeenCalledTimes(1)
  vi.unstubAllGlobals()

  for (const contradictory of [
    { ...confirmed, stagingHash: '0'.repeat(64) },
    { ...confirmed, profileId: other, effects: [{ ...profileEffect(input), entityId: other }] },
    { ...confirmed, effects: [{ ...profileEffect(input), action: 'update', previousRevision: 1, resultingRevision: 2 }] },
  ]) {
    await table.put(contradictory)
    await expect(health.operationReceipts.verify(validContext)).rejects.toMatchObject({ code: 'RECOVERY_REQUIRED' })
  }
  await table.put({ ...confirmed, stagingHash: 'synthetic hash' })
  await expect(health.operationReceipts.get(id)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
  await table.put({ ...confirmed, schemaVersion: 2 })
  await expect(insert()).rejects.toMatchObject({ code: 'SCHEMA_INCOMPATIBLE' })
  expect(await table.get(id)).toEqual({ ...confirmed, schemaVersion: 2 })
  expect(await core.operations.get(id)).toEqual(wrote)
  await expect(health.profiles.get(profileId)).rejects.toMatchObject({ code: 'NOT_FOUND' })
  for (const conn of [core, health, raw]) conn.close()
})

function profileEffect<T>(input: { effects: T[] }) { return input.effects[0] }

it('verifica evidencia de Kitchen y de Core en sus dominios, sin copiar huellas entre ellos', async () => {
  const core = await openCore(options())
  const kitchen = await openKitchen(options())
  const rawKitchen = await openDatabase(definitions.kitchen, 2, options())
  const rawCore = await openDatabase(definitions.core, 1, options())
  const dietaryTarget = {
    entityType: 'dietary_preference', entityId: profileId, action: 'create', expectedRevision: null,
  } as const
  const original = await core.operations.create({
    ...operationInput, intent: { ...operationInput.intent, health: null, kitchen: { sourceDrafts: [], targets: [dietaryTarget] } },
  })
  const envelope = { operationId: id, profileId, operationType: original.type, schemaVersion: 1 } as const
  const dietary = await kitchen.operationStaging.prepare(original, {
    ...envelope, sourceDrafts: [], domain: 'kitchen', payload: [{ ...dietaryTarget, record: migrationRecords.dietary }],
  })
  const local = await core.operationStaging.prepare(original.revision, prepareCoreInput)
  const dietaryHash = await sha256(canonicalJson(dietary))
  const localHash = await sha256(canonicalJson(local))
  const kitchenEvidence = {
    ...envelope, domain: 'kitchen', fencingToken: 1, appliedAt: tick, stagingHash: dietaryHash,
    effects: [{ entityType: 'dietary_preference', entityId: profileId, action: 'create', previousRevision: null, resultingRevision: 1 }],
  } as const
  await rawKitchen.db.transaction('rw', 'operationReceipts', tx => insertReceiptInTransaction(tx, {
    ...kitchenEvidence, effects: [...kitchenEvidence.effects],
  }))
  await kitchen.operationReceipts.verify({ ...original, fencingToken: 1 })
  const stored = await core.operations.get(id)
  const localEvidence = {
    ...envelope, domain: 'core', fencingToken: 1, appliedAt: tick, stagingHash: localHash,
    effects: [{ entityType: 'routine_preference', entityId: profileId, action: 'create', previousRevision: null, resultingRevision: 1 }],
  }
  const rawOperations = rawCore.db.table('operations')
  await rawOperations.put({ ...stored, fencingToken: 1, coreReceipt: localEvidence })
  await core.operationReceipts.verify(id)
  expect(canonicalJson(await core.operations.get(id))).not.toContain(dietaryHash)
  expect(await core.operationReceipts.listByProfile(profileId)).toHaveLength(1)
  await rawOperations.put({ ...stored, fencingToken: 1, coreStaging: null, coreReceipt: localEvidence })
  await expect(core.operationReceipts.verify(id)).rejects.toMatchObject({ code: 'RECOVERY_REQUIRED' })
  for (const conn of [core, kitchen, rawKitchen, rawCore]) conn.close()
})
