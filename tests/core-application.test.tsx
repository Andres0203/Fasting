// @vitest-environment node
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { definitions, migrationRecords, openCore, openDatabase } from './fixtures/migrations'
import {
  applySyntheticCore, coreAt, coreFixture, coreId, coreProfileId, coreRoutine,
  currentState, historicalStateFixture, verifyLocalCore,
} from './fixtures/core-application'
import { validateAppStateTransition } from '../apps/fasting/src/data/operations/local-application/core-transitions'
import { operationSchema } from '../apps/fasting/src/data/schemas/operations/operation'

let indexedDB: IDBFactory
const options = () => ({ indexedDB, IDBKeyRange })
beforeEach(() => { indexedDB = new IDBFactory() })
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

async function fixture(action: 'create' | 'update' = 'create') {
  const core = await openDatabase(definitions.core, 1, options())
  const scenario = coreFixture(action)
  await core.db.table('operations').add(scenario.operation)
  return { ...core, ...scenario }
}

it('aplica rutina y recibo Core, solo cambia metadatos autorizados y reconoce con contexto vigente', async () => {
  const { db, context, operation, close } = await fixture()
  const appliedAt = '2026-12-18T10:00:00Z'
  try {
    expect(await applySyntheticCore(db, { ...context, appliedAt })).toBe('applied')
    const row = await db.table('preferences').get(coreProfileId)
    expect(row).toMatchObject({ profileId: coreProfileId, revision: 1, metricsHidden: false, usualMealCount: 3 })
    const updated = operationSchema.parse(await db.table('operations').get(coreId))
    expect(updated).toEqual({
      ...operation, coreReceipt: updated.coreReceipt,
      revision: 5, updatedAt: appliedAt, steps: { ...operation.steps, core: 'applied' },
    })
    expect(updated.coreReceipt).toMatchObject({
      domain: 'core', fencingToken: 2, operationId: coreId, appliedAt,
      effects: [{ entityType: 'routine_preference', entityId: coreProfileId, action: 'create',
        previousRevision: null, resultingRevision: 1 }],
    })
    await verifyLocalCore(db, coreId)
    await expect(applySyntheticCore(db, context)).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(await applySyntheticCore(db, { ...context, operation: updated, appliedAt: '2027-01-01T10:00:00Z' }))
      .toBe('already_applied')
    expect(await db.table('operations').get(coreId)).toEqual(updated)
    expect(await db.table('preferences').get(coreProfileId)).toEqual(row)
  } finally {
    close()
  }
})

it.each([true, false])('preserva metricsHidden=%s y mantiene las tablas independientes intactas', async metricsHidden => {
  const { db, context, close } = await fixture('update')
  const core = await openCore(options())
  try {
    const appearance = await core.appearance.create({ profileId: coreProfileId, theme: 'dark', transparency: 'auto', motion: 'auto' })
    const visibility = await core.metricVisibility.create({ profileId: coreProfileId, metricKey: 'streaks', visible: false })
    const initial = { ...coreRoutine, updatedAt: coreRoutine.createdAt, revision: 1, usualMealCount: null, metricsHidden }
    await db.table('preferences').add(initial)
    expect(await applySyntheticCore(db, context)).toBe('applied')
    expect(await db.table('preferences').get(coreProfileId)).toEqual({
      ...coreRoutine, metricsHidden, revision: 2,
    })
    expect(await core.appearance.get(coreProfileId)).toEqual(appearance)
    expect(await core.metricVisibility.get([coreProfileId, 'streaks'])).toEqual(visibility)
    for (const table of ['appState', 'consents', 'consentEvents']) expect(await db.table(table).count()).toBe(0)
    expect(await indexedDB.databases()).toEqual([{ name: 'ritmo-core', version: 10 }])
  } finally {
    core.close()
    close()
  }
})

it('rechaza duplicado, ausente, revisión distinta, identidad ajena y contenido inválido', async () => {
  const creation = await fixture()
  await creation.db.table('preferences').add({ ...coreRoutine, metricsHidden: false })
  await expect(applySyntheticCore(creation.db, creation.context)).rejects.toMatchObject({ code: 'CONFLICT' })
  creation.close()
  indexedDB = new IDBFactory()

  const { db, context, close } = await fixture('update')
  try {
    await expect(applySyntheticCore(db, context)).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await db.table('preferences').add({ ...coreRoutine, revision: 2, metricsHidden: true })
    await expect(applySyntheticCore(db, context)).rejects.toMatchObject({ code: 'CONFLICT' })
    const stage = context.operation.coreStaging!
    for (const record of [{ ...stage.payload[0].record, metricsHidden: false }, { ...stage.payload[0].record, profileId: migrationRecords.healthDraft.id }]) {
      const invalid = { ...context.operation, coreStaging: { ...stage, payload: [{ ...stage.payload[0], record }] } }
      await db.table('operations').put(invalid)
      await expect(verifyLocalCore(db, coreId)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
      expect(await db.table('operations').get(coreId)).toEqual(invalid)
    }
  } finally {
    close()
  }
})

it('comprueba token y contexto persistidos y rechaza la aplicación inicial de onboarding', async () => {
  const { db, context, operation, close } = await fixture()
  try {
    for (const token of [1, 3]) await expect(applySyntheticCore(db, { ...context, fencingToken: token })).rejects
      .toMatchObject({ code: 'CONFLICT' })
    await expect(applySyntheticCore(db, { ...context, operation: { ...operation, attemptCount: 9 } })).rejects
      .toMatchObject({ code: 'CONFLICT' })
    for (const type of ['onboarding_step_save', 'onboarding_complete'] as const) {
      const blocked = operationSchema.parse({ ...operation, type, coreStaging: { ...operation.coreStaging, operationType: type } })
      await db.table('operations').put(blocked)
      await expect(applySyntheticCore(db, { ...context, operation: blocked })).rejects.toMatchObject({ code: 'CONFLICT' })
      expect(await db.table('operations').get(coreId)).toEqual(blocked)
    }
    expect(await db.table('preferences').count()).toBe(0)
  } finally {
    close()
  }
})

it('reconoce AppState histórico sin transición y detecta cambios del paso, perfil, versión o revisión', async () => {
  const { db, close } = await fixture()
  const historical = await historicalStateFixture()
  try {
    await db.table('operations').put(historical.operation)
    await db.table('appState').add(historical.state)
    await verifyLocalCore(db, coreId)
    expect(await applySyntheticCore(db, {
      mode: 'synthetic', operation: historical.operation, fencingToken: 2, appliedAt: coreAt,
    })).toBe('already_applied')
    expect(await db.table('operations').get(coreId)).toEqual(historical.operation)
    expect(await db.table('appState').get('app')).toEqual(historical.state)
    for (const patch of [{ onboardingStep: 3 }, { activeProfileId: null }, { onboardingVersion: 2 }, { revision: 3 }]) {
      await db.table('appState').put({ ...historical.state, ...patch })
      await expect(verifyLocalCore(db, coreId)).rejects.toMatchObject({ code: 'RECOVERY_REQUIRED' })
    }
  } finally {
    close()
  }
})

it('rechaza AppState durante profile_update aun si el staging y la intención son estructuralmente válidos', async () => {
  const { db, close } = await fixture()
  const { operation: historical } = await historicalStateFixture()
  const proposed = operationSchema.parse({
    ...historical, type: 'profile_update', coreReceipt: null,
    steps: { ...historical.steps, core: 'prepared' },
    coreStaging: { ...historical.coreStaging, operationType: 'profile_update' },
  })
  try {
    await db.table('operations').put(proposed)
    await expect(applySyntheticCore(db, { mode: 'synthetic', fencingToken: 2, appliedAt: coreAt, operation: proposed }))
      .rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
    expect(await db.table('appState').count()).toBe(0)
    expect(await db.table('operations').get(coreId)).toEqual(proposed)
  } finally {
    close()
  }
})

it('valida solo la matriz inequívoca de AppState con paso explícito', () => {
  const old = { ...currentState, onboardingStatus: 'not_started', onboardingStep: null }
  const next = { ...currentState, onboardingStep: 1, revision: 2 }
  expect(validateAppStateTransition(old, next, 1)).toBe('transition')
  for (const step of [1, 2, 3] as const) {
    expect(validateAppStateTransition(currentState, { ...currentState, onboardingStep: step, revision: 2 }, step)).toBe('transition')
  }
  const completed = { ...currentState, onboardingStatus: 'completed', onboardingStep: null }
  expect(validateAppStateTransition(completed, completed, null)).toBe('recognition')
  for (const [from, to, step] of [
    [old, { ...next, onboardingStep: 2 }, 2],
    [currentState, { ...currentState, onboardingStep: 4, revision: 2 }, 4],
    [currentState, { ...currentState, revision: 2 }, 1],
    [currentState, { ...old, revision: 2 }, null],
    [currentState, { ...completed, revision: 2 }, null],
    [completed, next, 1],
    [completed, { ...completed, revision: 2 }, null],
    [old, { ...next, onboardingVersion: 2 }, 1],
    [old, { ...next, activeProfileId: migrationRecords.healthDraft.id }, 1],
    [{ ...old, activeProfileId: null }, next, 1],
  ] as const) expect(() => validateAppStateTransition(from, to, step)).toThrow(expect.objectContaining({ code: 'CONFLICT' }))
  expect(() => validateAppStateTransition(null, next, 1)).toThrow(expect.objectContaining({ code: 'NOT_FOUND' }))
})

it.each([
  ['preferences', 'UnknownError', 'TRANSACTION_FAILED'],
  ['operations', 'QuotaExceededError', 'QUOTA_EXCEEDED'],
] as const)('revierte rutina y operación al fallar %s', async (failTable, name, code) => {
  const { db, context, operation, close } = await fixture('update')
  const previous = { ...coreRoutine, revision: 1, usualMealCount: null, metricsHidden: true }
  await db.table('preferences').add(previous)
  const prototype: IDBObjectStore = Object.getPrototypeOf(db.backendDB().transaction('preferences').objectStore('preferences'))
  const put = prototype.put
  const writes: string[] = []
  vi.spyOn(prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...args) {
    writes.push(this.name)
    if (this.name === failTable) throw new DOMException('Private synthetic detail', name)
    return put.apply(this, args)
  })
  try {
    await expect(applySyntheticCore(db, context)).rejects.toMatchObject({
      code, message: expect.not.stringContaining('Private synthetic detail'),
    })
    expect(writes).toEqual(failTable === 'operations' ? ['preferences', 'operations'] : ['preferences'])
    expect(await db.table('preferences').get(coreProfileId)).toEqual(previous)
    expect(await db.table('operations').get(coreId)).toEqual(operation)
  } finally {
    close()
  }
})

it('distingue cambio de operación durante digest de cambio independiente de métricas', async () => {
  const { db, context, operation, close } = await fixture('update')
  const previous = { ...coreRoutine, revision: 1, usualMealCount: null, metricsHidden: false }
  await db.table('preferences').add(previous)
  const subtle = crypto.subtle
  const digest = vi.fn(async (algorithm: AlgorithmIdentifier, data: BufferSource) => {
    await db.table('operations').put({ ...operation, revision: operation.revision + 1 })
    return subtle.digest(algorithm, data)
  })
  vi.stubGlobal('crypto', { subtle: { digest } })
  try {
    await expect(applySyntheticCore(db, context)).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(await db.table('preferences').get(coreProfileId)).toEqual(previous)
    expect(await db.table('operations').get(coreId)).toMatchObject({ coreReceipt: null, revision: 5 })
    await db.table('operations').put(operation)
    digest.mockImplementationOnce(async (algorithm, data) => {
      await db.table('preferences').put({ ...previous, revision: 2, metricsHidden: true })
      return subtle.digest(algorithm, data)
    })
    await expect(applySyntheticCore(db, context)).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(await db.table('preferences').get(coreProfileId)).toEqual({ ...previous, revision: 2, metricsHidden: true })
    expect(await db.table('operations').get(coreId)).toEqual(operation)
  } finally {
    close()
  }
})

it('preserva evidencia contradictoria de cancelación, ausencia de staging o recibo, hash y token', async () => {
  const { db, context, close } = await fixture()
  try {
    await applySyntheticCore(db, context)
    const row = operationSchema.parse(await db.table('operations').get(coreId))
    const receipt = row.coreReceipt!
    const patches = [
      { status: 'failed', terminationReason: 'cancelled' },
      { coreStaging: null }, { coreReceipt: null }, { coreReceipt: { ...receipt, stagingHash: '0'.repeat(64) } },
      { coreReceipt: { ...receipt, fencingToken: 3 } }, { steps: { ...row.steps, core: 'prepared' } },
    ]
    for (const patch of patches) {
      const corrupt = { ...row, ...patch }
      await db.table('operations').put(corrupt)
      await expect(verifyLocalCore(db, coreId)).rejects.toMatchObject({ code: 'RECOVERY_REQUIRED' })
      expect(await db.table('operations').get(coreId)).toEqual(corrupt)
    }
  } finally {
    close()
  }
})

it('conserva evidencia poscommit si falla V3 y verifica tras reabrir sin repetir', async () => {
  const { db, context, close } = await fixture()
  const prototype: IDBObjectStore = Object.getPrototypeOf(db.backendDB().transaction('preferences').objectStore('preferences'))
  const get = prototype.get
  const fault = vi.spyOn(prototype, 'get').mockImplementation(function (this: IDBObjectStore, key) {
    if (this.name === 'preferences' && this.transaction.mode === 'readonly') throw new DOMException('Synthetic read failure', 'UnknownError')
    return get.call(this, key)
  })
  await expect(applySyntheticCore(db, context)).rejects.toMatchObject({ code: 'RECOVERY_REQUIRED' })
  fault.mockRestore()
  const committed = operationSchema.parse(await db.table('operations').get(coreId))
  expect(committed).toMatchObject({ revision: 5, coreReceipt: expect.any(Object) })
  close()

  const reopened = await openDatabase(definitions.core, 1, options())
  try {
    expect(await applySyntheticCore(reopened.db, { ...context, operation: committed })).toBe('already_applied')
    const row = await reopened.db.table('preferences').get(coreProfileId)
    await reopened.db.table('preferences').put({ ...row, metricsHidden: true })
    await verifyLocalCore(reopened.db, coreId)
    for (const patch of [{ usualMealCount: 4 }, { revision: 2 }]) {
      await reopened.db.table('preferences').put({ ...row, ...patch })
      await expect(verifyLocalCore(reopened.db, coreId)).rejects.toMatchObject({ code: 'RECOVERY_REQUIRED' })
    }
    await reopened.db.table('preferences').delete(coreProfileId)
    await expect(verifyLocalCore(reopened.db, coreId)).rejects.toMatchObject({ code: 'RECOVERY_REQUIRED' })
    expect(await reopened.db.table('operations').get(coreId)).toEqual(committed)
  } finally {
    reopened.close()
  }
})
