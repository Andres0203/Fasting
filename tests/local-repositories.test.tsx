// @vitest-environment node
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { contractVersion, openCore, openHealth, openKitchen, supportedVersions } from '../apps/fasting/src/data/databases/local'
import { consentKeySchema, initialAppState } from '../apps/fasting/src/data/schemas'

const profileId = '11111111-1111-4111-8111-111111111111'
const anotherProfileId = '22222222-2222-4222-8222-222222222222'
const syntheticId = (n: number) => '33333333-3333-4333-8333-' + String(n).padStart(12, '0')
const t0 = '2026-02-28T12:00:00.000Z'
const t1 = '2026-02-28T12:00:01.000Z'
const profileInput = {
  id: profileId, displayName: null, birthDate: null, ageYears: null, ageRecordedAt: null,
  sexForCalculations: null, heightCm: null, activityLevel: null, timezone: 'America/Bogota',
}
const weight = {
  profileId, type: 'weight', value: 80, unit: 'kg', source: 'manual', measuredAt: t0,
} as const
const diet = {
  profileId, dietType: null, customDietDescription: null,
  preferredFoods: null, dislikedFoods: [], excludedFoods: null, allergies: null, intolerances: null,
  carbohydratePreference: null, cookingPreference: null, budgetPreference: null, maxPreparationMinutes: null,
}
const coreKey = 'sync.health'
const policy = 'test-policy'
let factory: IDBFactory
let now: string
let nextId: number
let cleanup: (() => void)[]

function options() {
  return { indexedDB: factory, IDBKeyRange, now: () => new Date(now), newEventId: () => syntheticId(nextId) }
}

async function tracked<T extends { close: () => void }>(pending: Promise<T>) {
  const value = await pending
  cleanup.push(() => value.close())
  return value
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function native(name: string, version?: number, upgrade?: (db: IDBDatabase) => void) {
  const request = factory.open(name, version)
  request.onupgradeneeded = () => upgrade?.(request.result)
  return tracked(requestResult(request))
}

function mutate(db: IDBDatabase, store: string, change: (table: IDBObjectStore) => void) {
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction(store, 'readwrite')
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error)
    change(tx.objectStore(store))
  })
}

beforeEach(() => {
  factory = new IDBFactory()
  now = t0
  nextId = 1
  cleanup = []
})
afterEach(() => {
  cleanup.reverse().forEach(close => close())
  vi.restoreAllMocks()
})

describe('bases locales versión 1', () => {
  it('abre explícitamente, cierra sin reabrir por operación y permite abrir de nuevo', async () => {
    expect(await factory.databases()).toEqual([])
    expect(contractVersion).toBe(1)
    expect(supportedVersions).toEqual({ core: 1, health: 2, kitchen: 2 })
    const core = await tracked(openCore(options()))
    const initial = await core.appState.create({ ...initialAppState, onboardingVersion: 1 })
    expect(await factory.databases()).toEqual([{ name: 'ritmo-core', version: 10 }])
    core.close()
    await expect(core.appState.get('app')).rejects.toMatchObject({ code: 'STORAGE_UNAVAILABLE' })
    const reopened = await tracked(openCore(options()))
    expect(await reopened.appState.get('app')).toEqual(initial)
  })

  it('instala exactamente las tablas, las claves y la unicidad aprobadas', async () => {
    await Promise.all([tracked(openCore(options())), tracked(openHealth(options())), tracked(openKitchen(options()))])
    const expected = {
      core: {
        appState: ['id'], preferences: ['profileId'], appearance: ['profileId'],
        metricVisibility: [['profileId', 'metricKey'], 'profileId'],
        consents: [['profileId', 'consentKey'], 'profileId'],
        consentEvents: ['id', '[profileId+occurredAt]'], operations: ['id', 'status', 'updatedAt'],
      },
      health: {
        profiles: ['id'], goals: ['id', '[profileId+status]'],
        measurements: ['id', '[profileId+type+measuredAt]'],
        fastingPreferences: ['profileId'], healthProfiles: ['profileId'],
        drafts: ['id', '&[profileId+formKey]'],
        operationStaging: ['operationId', 'profileId'], operationReceipts: ['operationId', 'profileId'],
      },
      kitchen: {
        dietaryPreferences: ['profileId'], drafts: ['id', '&[profileId+formKey]'],
        operationStaging: ['operationId', 'profileId'], operationReceipts: ['operationId', 'profileId'],
      },
    }
    expect((await factory.databases()).map(db => db.name).sort()).toEqual(['ritmo-core', 'ritmo-health', 'ritmo-kitchen'])
    for (const [domain, tables] of Object.entries(expected)) {
      const db = await native('ritmo-' + domain)
      expect(db.version).toBe(domain === 'core' ? 10 : 20)
      expect(Array.from(db.objectStoreNames).sort()).toEqual(Object.keys(tables).sort())
      const tx = db.transaction(Object.keys(tables))
      for (const [name, [primary, ...indexes]] of Object.entries(tables)) {
        const table = tx.objectStore(name)
        expect(table.keyPath).toEqual(primary)
        expect(table.autoIncrement).toBe(false)
        expect(Array.from(table.indexNames)).toEqual(indexes.map(index => String(index).replace(/^&/, '')).sort())
        for (const index of indexes.map(String)) {
          const name = index.replace(/^&/, '')
          expect(table.index(name).unique).toBe(index.startsWith('&'))
          expect(table.index(name).multiEntry).toBe(false)
          expect(table.index(name).keyPath).toEqual(name.startsWith('[') ? name.slice(1, -1).split('+') : name)
        }
      }
    }
  })

  it('cierra en versionchange y rechaza bases más nuevas sin tocar sus registros', async () => {
    const kitchen = await tracked(openKitchen(options()))
    const original = await kitchen.dietaryPreferences.create(diet)
    const newer = await native('ritmo-kitchen', 30, db => db.createObjectStore('future'))
    await expect(kitchen.dietaryPreferences.get(profileId)).rejects.toMatchObject({ code: 'SCHEMA_INCOMPATIBLE' })
    await expect(openKitchen(options())).rejects.toMatchObject({ code: 'SCHEMA_INCOMPATIBLE' })
    expect(newer.objectStoreNames.contains('future')).toBe(true)
    expect(await requestResult(newer.transaction('dietaryPreferences').objectStore('dietaryPreferences').get(profileId)))
      .toEqual(original)
  })

  it.each([1, 10])('rechaza una estructura ajena en versión nativa %i sin cambiarla', async version => {
    const existing = await native('ritmo-core', version, db => db.createObjectStore('legacy'))
    await mutate(existing, 'legacy', table => table.put('synthetic', 'marker'))
    existing.close()
    await expect(openCore(options())).rejects.toMatchObject({ code: 'SCHEMA_INCOMPATIBLE' })
    const unchanged = await native('ritmo-core')
    expect(unchanged.version).toBe(version)
    expect(Array.from(unchanged.objectStoreNames)).toEqual(['legacy'])
    expect(await requestResult(unchanged.transaction('legacy').objectStore('legacy').get('marker'))).toBe('synthetic')
  })

  it('informa bloqueo sin forzar el cierre ni actualizar al liberarse', async () => {
    const holder = await native('ritmo-health', 1, db => db.createObjectStore('legacy'))
    await mutate(holder, 'legacy', table => table.put('marker', 'id'))
    await expect(openHealth(options())).rejects.toMatchObject({ code: 'DATABASE_BLOCKED' })
    expect(await requestResult(holder.transaction('legacy').objectStore('legacy').get('id'))).toBe('marker')
    holder.close()
    const reopened = await native('ritmo-health')
    expect(reopened.version).toBe(1)
    expect(Array.from(reopened.objectStoreNames)).toEqual(['legacy'])
  })

  it('sanea un error de almacenamiento incluso si el error original contiene datos', async () => {
    vi.spyOn(factory, 'open').mockImplementation(() => { throw new DOMException('synthetic payload', 'SecurityError') })
    const result = await openCore(options()).catch((error: unknown) => error)
    expect(result).toMatchObject({ code: 'STORAGE_UNAVAILABLE' })
    expect(String(result)).not.toContain('synthetic payload')
    expect(result).not.toHaveProperty('cause')
  })
})

describe('repositorios locales', () => {
  it('guarda, recupera y revisa entidades sin cambiar su identidad ni su fecha de creación', async () => {
    const [health, core, kitchen] = await Promise.all([
      tracked(openHealth(options())), tracked(openCore(options())), tracked(openKitchen(options())),
    ])
    const app = await core.appState.create({ ...initialAppState, onboardingVersion: 1 })
    const goal = await health.goals.create({
      profileId, id: syntheticId(1), type: 'reduce_fat', priority: 1, status: 'active',
      targetValue: 75, targetUnit: 'kg', targetDate: null,
    })
    const measurement = await health.measurements.create({ ...weight, id: syntheticId(2) })
    await health.profiles.create(profileInput)
    const fasting = await health.fastingPreferences.create({
      profileId, timezone: 'America/Bogota', mode: 'habitual', fastingMinutes: 720, usualStartTime: '00:00',
    })
    const healthProfile = await health.healthProfiles.create({
      profileId, reportedConditions: null, reportedMedications: null, digestiveTriggers: null,
      digestiveSymptoms: null, eatingDifficulties: null, physicalLimitations: null,
      usualHungerPeriods: null, hungerFrequency: null, sleepQuality: null, notes: null,
    })
    const preferences = await core.preferences.create({
      profileId, routineType: null, usualSleepTime: null, usualWakeTime: null,
      usualMealCount: null, metricsHidden: false,
    })
    const appearance = await core.appearance.create({ profileId, theme: 'auto', transparency: 'auto', motion: 'auto' })
    const streaks = await core.metricVisibility.create({ profileId, metricKey: 'streaks', visible: false })
    const dietary = await kitchen.dietaryPreferences.create(diet)
    expect(await health.goals.byStatus(profileId, 'active')).toEqual([goal])
    expect(await health.goals.get(goal.id)).toEqual(goal)
    expect(await health.goals.byStatus(anotherProfileId, 'active')).toEqual([])
    expect(await health.fastingPreferences.get(profileId)).toEqual(fasting)
    expect(await health.healthProfiles.get(profileId)).toEqual(healthProfile)
    expect(await core.preferences.get(profileId)).toEqual(preferences)
    expect(await core.appearance.get(profileId)).toEqual(appearance)
    expect(await core.metricVisibility.byProfile(profileId)).toEqual([streaks])
    expect(await kitchen.dietaryPreferences.get(profileId)).toEqual(dietary)

    now = t1
    const updated = await Promise.all([
      core.appState.update('app', app.revision, { onboardingStatus: 'in_progress', onboardingStep: 4 }),
      core.preferences.update(profileId, preferences.revision, { metricsHidden: true }),
      core.appearance.update(profileId, appearance.revision, { theme: 'dark' }),
      health.measurements.update(measurement.id, measurement.revision, { value: 79 }),
      health.fastingPreferences.update(profileId, fasting.revision, { mode: 'disabled', fastingMinutes: null, usualStartTime: null }),
      health.healthProfiles.update(profileId, healthProfile.revision, { sleepQuality: 4 }),
      kitchen.dietaryPreferences.update(profileId, dietary.revision, { allergies: ['Ejemplo sintético'] }),
    ])
    const metadata = { revision: 2, createdAt: t0, updatedAt: t1 }
    expect(updated).toEqual([
      { ...app, ...metadata, onboardingStatus: 'in_progress', onboardingStep: 4 },
      { ...preferences, ...metadata, metricsHidden: true },
      { ...appearance, ...metadata, theme: 'dark' },
      { ...measurement, ...metadata, value: 79 },
      { ...fasting, ...metadata, mode: 'disabled', fastingMinutes: null, usualStartTime: null },
      { ...healthProfile, ...metadata, sleepQuality: 4 },
      { ...dietary, ...metadata, allergies: ['Ejemplo sintético'] },
    ])
    expect(await health.profiles.update(profileId, 1, { displayName: 'Ejemplo' })).toMatchObject({
      id: profileId, displayName: 'Ejemplo', createdAt: t0, updatedAt: t1, revision: 2,
    })
    expect(await health.measurements.get(measurement.id)).toEqual(updated[3])
    expect(await core.metricVisibility.update([profileId, 'streaks'], 1, { visible: true })).toMatchObject({
      profileId, metricKey: 'streaks', visible: true, revision: 2,
    })
    expect(await health.goals.update(goal.id, 1, { status: 'paused' })).toMatchObject({ status: 'paused', revision: 2 })
    expect(await health.goals.byStatus(profileId, 'active')).toEqual([])
    expect(await health.goals.byStatus(profileId, 'paused')).toHaveLength(1)

    expect(health).not.toHaveProperty('dietaryPreferences')
    expect(core).not.toHaveProperty('dietaryPreferences')
    expect(kitchen).not.toHaveProperty('profiles')
    expect(kitchen.drafts).toBeDefined()
    expect(core).not.toHaveProperty('drafts')
    expect(core.operations).not.toHaveProperty('put')
    expect(core.operations).not.toHaveProperty('delete')
  })

  it('valida claves compuestas, conserva identidad y aísla perfiles y categorías', async () => {
    const core = await tracked(openCore(options()))
    const key = [profileId, 'streaks'] as const
    const metrics = core.metricVisibility
    const local = { profileId, metricKey: 'streaks', visible: false } as const
    await expect(metrics.get([...key])).rejects.toMatchObject({ code: 'NOT_FOUND' })
    const saved = await metrics.create(local)
    const other = await metrics.create({ ...local, profileId: anotherProfileId, visible: true })
    const sameProfile = await metrics.create({ ...local, metricKey: 'hydration' })
    expect(await metrics.get([...key])).toEqual(saved)
    expect(await metrics.byProfile(profileId)).toEqual([sameProfile, saved])
    expect(await metrics.byProfile(anotherProfileId)).toEqual([other])
    await expect(metrics.create({ ...local, visible: true })).rejects.toMatchObject({ code: 'CONFLICT' })
    await expect(metrics.get(['invalid', 'streaks'])).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
    const reassignment = { profileId: anotherProfileId, metricKey: 'hydration', visible: true }
    await expect(metrics.update([...key], 1, reassignment)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
    const changed = await metrics.update([...key], 1, { visible: true })
    await expect(metrics.update([...key], 1, { visible: false })).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(await metrics.get([...key])).toEqual(changed)

    await expect(core.consents.get(profileId, coreKey)).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(core.consents.initialize(profileId, '')).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
    expect(await core.consents.byProfile(profileId)).toEqual([])
    await core.consents.initialize(profileId, policy)
    await core.consents.initialize(anotherProfileId, policy)
    await core.consents.change(profileId, coreKey, 1, true, policy)
    await expect(core.consents.change(profileId, coreKey, 1, false, policy)).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(await core.consents.get(anotherProfileId, coreKey)).toMatchObject({ enabled: false, revision: 1 })
    expect(await core.consentEvents.byProfile(anotherProfileId)).toEqual([])
  })

  it('distingue ausencia, duplicado, corrupción en lectura y entradas inválidas', async () => {
    const health = await tracked(openHealth(options()))
    await expect(health.profiles.get(profileId)).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(health.profiles.create({ ...profileInput, heightCm: -1 })).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
    const original = await health.profiles.create(profileInput)
    await expect(health.profiles.create({ ...profileInput, displayName: 'Duplicado' }))
      .rejects.toMatchObject({ code: 'CONFLICT' })
    const identityChange = { id: anotherProfileId, displayName: 'Intento' }
    await expect(health.profiles.update(profileId, 1, identityChange)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
    await expect(health.profiles.update(profileId, 1, { heightCm: 0 })).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
    expect(await health.profiles.get(profileId)).toEqual(original)

    const raw = await native('ritmo-health')
    const invalid = { ...original, heightCm: -1 }
    await mutate(raw, 'profiles', table => table.put(invalid))
    await expect(health.profiles.get(profileId)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
    await expect(health.profiles.update(profileId, 1, { heightCm: 180 })).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
    expect(await requestResult(raw.transaction('profiles').objectStore('profiles').get(profileId))).toEqual(invalid)

    const validWeight = await health.measurements.create({ ...weight, id: syntheticId(1) })
    await mutate(raw, 'measurements', table => table.add({ ...validWeight, id: syntheticId(2), value: -1 }))
    await expect(health.measurements.byType(profileId, 'weight')).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
    expect(await requestResult(raw.transaction('measurements').objectStore('measurements').count())).toBe(2)
  })

  it('serializa revisiones esperadas entre dos conexiones independientes', async () => {
    const [left, right] = await Promise.all([tracked(openHealth(options())), tracked(openHealth(options()))])
    await left.profiles.create(profileInput)
    now = t1
    const results = await Promise.allSettled([
      left.profiles.update(profileId, 1, { displayName: 'A' }),
      right.profiles.update(profileId, 1, { displayName: 'B' }),
    ])
    const [winner] = results.filter(result => result.status === 'fulfilled')
    const [loser] = results.filter(result => result.status === 'rejected')
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1)
    expect(loser?.reason).toMatchObject({ code: 'CONFLICT' })
    expect(await right.profiles.get(profileId)).toEqual(winner?.value)
    expect(winner?.value).toMatchObject({ revision: 2, updatedAt: t1, createdAt: t0 })
  })

  it('ordena mediciones por tiempo UTC sin redondear ni reescribir sus instantes', async () => {
    const health = await tracked(openHealth(options()))
    const ordered = [
      '2026-02-28T12:00:00Z',
      '2026-02-28T12:00:00.0001Z',
      '2026-02-28T12:00:00.0999999Z',
      '2026-02-28T12:00:00.1Z',
      '2026-02-28T12:00:01Z',
    ]
    for (const [index, measuredAt] of [...ordered].reverse().entries()) {
      await health.measurements.create({ ...weight, id: syntheticId(index), measuredAt })
    }
    await health.measurements.create({ ...weight, id: syntheticId(10), profileId: anotherProfileId })
    expect((await health.measurements.byType(profileId, 'weight')).map(row => row.measuredAt)).toEqual(ordered)
  })

  it('sanea cuota y fallo de transacción y conserva el valor anterior', async () => {
    const kitchen = await tracked(openKitchen(options()))
    const saved = await kitchen.dietaryPreferences.create(diet)
    const raw = await native('ritmo-kitchen')
    const prototype: IDBObjectStore = Object.getPrototypeOf(
      raw.transaction('dietaryPreferences').objectStore('dietaryPreferences'),
    )
    for (const [name, code] of [['QuotaExceededError', 'QUOTA_EXCEEDED'], ['UnknownError', 'TRANSACTION_FAILED']]) {
      const mock = vi.spyOn(prototype, 'put').mockImplementation(() => { throw new DOMException('synthetic payload', name) })
      await expect(kitchen.dietaryPreferences.update(profileId, 1, { allergies: ['Ejemplo'] }))
        .rejects.toMatchObject({ code, message: expect.not.stringContaining('synthetic payload') })
      mock.mockRestore()
      expect(await kitchen.dietaryPreferences.get(profileId)).toEqual(saved)
    }
  })
})

describe('integridad bajo demanda', () => {
  it('cuenta registros válidos y corruptos, incluidos los que el índice omite', async () => {
    const health = await tracked(openHealth(options()))
    const valid = await health.measurements.create({ ...weight, id: syntheticId(1) })
    const raw = await native('ritmo-health')
    const withoutDate = {
      id: syntheticId(2), profileId, type: 'weight', value: 777, unit: 'kg', source: 'manual',
      createdAt: t0, updatedAt: t0, revision: 1,
    }
    await mutate(raw, 'measurements', table => table.add(withoutDate))
    const corrupt = { ...valid, id: syntheticId(3), type: null }
    await mutate(raw, 'measurements', table => table.add(corrupt))
    await mutate(raw, 'drafts', table => table.add({ id: 'reserved' }))

    expect(await health.measurements.byType(profileId, 'weight')).toEqual([valid])
    expect(await health.checkIntegrity()).toEqual([
      { table: 'profiles', checked: 0, invalid: 0 },
      { table: 'goals', checked: 0, invalid: 0 },
      { table: 'measurements', checked: 3, invalid: 2 },
      { table: 'fastingPreferences', checked: 0, invalid: 0 },
      { table: 'healthProfiles', checked: 0, invalid: 0 },
      { table: 'drafts', checked: 1, invalid: 1 },
      { table: 'operationStaging', checked: 0, invalid: 0 },
      { table: 'operationReceipts', checked: 0, invalid: 0 },
    ])
    expect(await requestResult(raw.transaction('measurements').objectStore('measurements').getAll()))
      .toEqual([valid, withoutDate, corrupt])
  })

  it('comprueba core y cocina por separado e incluye operaciones y borradores', async () => {
    const core = await tracked(openCore(options()))
    const kitchen = await tracked(openKitchen(options()))
    await core.appState.create({ ...initialAppState, onboardingVersion: 1 })
    const stored = await kitchen.dietaryPreferences.create(diet)
    const rawCore = await native('ritmo-core')
    const rawKitchen = await native('ritmo-kitchen')
    await mutate(rawCore, 'operations', table => table.add({ id: 'reserved' }))
    await mutate(rawKitchen, 'drafts', table => table.add({ id: 'reserved' }))
    await mutate(rawKitchen, 'dietaryPreferences', table => table.put({ ...stored, allergies: 'synthetic' }))
    expect(await core.checkIntegrity()).toEqual([
      { table: 'appState', checked: 1, invalid: 0 },
      { table: 'preferences', checked: 0, invalid: 0 },
      { table: 'appearance', checked: 0, invalid: 0 },
      { table: 'metricVisibility', checked: 0, invalid: 0 },
      { table: 'consents', checked: 0, invalid: 0 },
      { table: 'consentEvents', checked: 0, invalid: 0 },
      { table: 'operations', checked: 1, invalid: 1 },
    ])
    expect(await kitchen.checkIntegrity()).toEqual([
      { table: 'dietaryPreferences', checked: 1, invalid: 1 },
      { table: 'drafts', checked: 1, invalid: 1 },
      { table: 'operationStaging', checked: 0, invalid: 0 },
      { table: 'operationReceipts', checked: 0, invalid: 0 },
    ])
    core.close()
    await expect(core.checkIntegrity()).rejects.toMatchObject({ code: 'STORAGE_UNAVAILABLE' })
  })
})

describe('consentimientos', () => {
  it('inicializa las diez categorías en false, sin eventos ni resets al repetir', async () => {
    const [a, b] = await Promise.all([tracked(openCore(options())), tracked(openCore(options()))])
    await Promise.all([a.consents.initialize(profileId, policy), b.consents.initialize(profileId, policy)])
    const entries = await a.consents.byProfile(profileId)
    expect(entries.map(row => row.consentKey).sort()).toEqual([...consentKeySchema.options].sort())
    expect(entries.every(row => row.enabled === false && row.revision === 1)).toBe(true)
    expect(await b.consentEvents.byProfile(profileId)).toEqual([])
    now = t1
    const changed = await a.consents.change(profileId, coreKey, 1, true, policy)
    await b.consents.initialize(profileId, 'other-policy')
    expect(await b.consents.get(profileId, coreKey)).toEqual(changed)
    expect(await b.consents.change(profileId, coreKey, 2, true, policy)).toEqual(changed)
    expect(await b.consentEvents.byProfile(profileId)).toEqual([{
      id: syntheticId(1), profileId, consentKey: coreKey,
      previousValue: false, newValue: true, policyVersion: policy, occurredAt: t1,
    }])
    expect(a.consents).not.toHaveProperty('update')
    expect(a.consentEvents).not.toHaveProperty('create')
  })

  it('revierte el estado si el evento no puede añadirse y permite reintentar', async () => {
    const core = await tracked(openCore(options()))
    await core.consents.initialize(profileId, policy)
    const enabled = await core.consents.change(profileId, coreKey, 1, true, policy)
    await expect(core.consents.change(profileId, coreKey, 2, false, policy)).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(await core.consents.get(profileId, coreKey)).toEqual(enabled)
    expect(await core.consentEvents.byProfile(profileId)).toHaveLength(1)

    nextId = 2
    now = t1
    const revoked = await core.consents.change(profileId, coreKey, 2, false, policy)
    expect(revoked).toMatchObject({ enabled: false, revision: 3, createdAt: t0, updatedAt: t1 })
    expect(await core.consentEvents.get(syntheticId(2))).toMatchObject({ previousValue: true, newValue: false })
  })

  it('revierte la escritura ya aplicada al inyectar un fallo al añadir el evento', async () => {
    const core = await tracked(openCore(options()))
    await core.consents.initialize(profileId, policy)
    const before = await core.consents.get(profileId, coreKey)
    const raw = await native('ritmo-core')
    const prototype: IDBObjectStore = Object.getPrototypeOf(raw.transaction('consentEvents').objectStore('consentEvents'))
    const originalPut = prototype.put
    const originalAdd = prototype.add
    let stateWritten = false
    let stateWrittenBeforeEvent = false
    const put = vi.spyOn(prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...args) {
      const request = originalPut.apply(this, args)
      if (this.name === 'consents') {
        request.addEventListener('success', () => { stateWritten = true })
      }
      return request
    })
    const add = vi.spyOn(prototype, 'add').mockImplementation(function (this: IDBObjectStore, ...args) {
      if (this.name !== 'consentEvents') return originalAdd.apply(this, args)
      stateWrittenBeforeEvent = stateWritten
      throw new DOMException('synthetic event failure', 'UnknownError')
    })
    now = t1
    const newPolicy = 'updated-test-policy'
    await expect(core.consents.change(profileId, coreKey, before.revision, true, newPolicy))
      .rejects.toMatchObject({ code: 'TRANSACTION_FAILED', message: expect.not.stringContaining('synthetic event failure') })
    expect(stateWrittenBeforeEvent).toBe(true)
    put.mockRestore()
    add.mockRestore()

    expect(await core.consents.get(profileId, coreKey)).toEqual(before)
    expect(await requestResult(raw.transaction('consentEvents').objectStore('consentEvents').count())).toBe(0)
    const retried = await core.consents.change(profileId, coreKey, before.revision, true, newPolicy)
    expect(retried).toEqual({ ...before, enabled: true, policyVersion: newPolicy, revision: 2, updatedAt: t1 })
    expect(await core.consentEvents.byProfile(profileId)).toEqual([{
      id: syntheticId(1), profileId, consentKey: coreKey, previousValue: false, newValue: true,
      policyVersion: newPolicy, occurredAt: t1,
    }])
  })

  it('valida y ordena los eventos recuperados por perfil sin cambiar su representación', async () => {
    const core = await tracked(openCore(options()))
    const raw = await native('ritmo-core')
    const event = {
      profileId, consentKey: coreKey, previousValue: false, newValue: true, policyVersion: policy,
    }
    const first = { ...event, id: syntheticId(2), occurredAt: '2026-02-28T12:00:00Z' }
    const second = { ...event, id: syntheticId(1), occurredAt: '2026-02-28T12:00:00.0001Z' }
    await mutate(raw, 'consentEvents', table => {
      table.add(second)
      table.add(first)
      table.add({ ...first, profileId: anotherProfileId, id: syntheticId(3) })
    })
    expect(await core.consentEvents.byProfile(profileId)).toEqual([first, second])
    await mutate(raw, 'consentEvents', table => table.put({ ...second, newValue: 'invalid' }))
    await expect(core.consentEvents.byProfile(profileId)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
    await expect(core.consentEvents.get(second.id)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
  })
})
