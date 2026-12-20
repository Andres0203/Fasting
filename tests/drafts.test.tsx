// @vitest-environment node
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { openCore, openHealth, openKitchen } from '../apps/fasting/src/data/databases/local'
import type { DraftInput } from '../apps/fasting/src/data/schemas/drafts'
import { onboardingCandidates } from '../apps/fasting/src/domain/drafts/recovery'
import { openDraftSession } from '../apps/fasting/src/domain/drafts/session'

const uuid = (n: number) => '11111111-1111-4111-8111-' + String(n).padStart(12, '0')
const profileId = uuid(100)
const at = '2026-12-18T12:00:00.000Z'
const personal: DraftInput<'personal_profile'> = {
  id: uuid(1), profileId, formKey: 'personal_profile',
  payload: { displayName: 'Ejemplo', ageYears: 28 },
  baseRevisions: { profile: null },
}
const diet: DraftInput<'dietary_preferences'> = {
  id: uuid(2), profileId, formKey: 'dietary_preferences',
  payload: { allergies: null, excludedFoods: [] },
  baseRevisions: { profile: null, record: null },
}
const profile = {
  id: profileId, displayName: null, birthDate: null, sexForCalculations: null,
  heightCm: null, activityLevel: null, timezone: 'UTC', ageYears: null, ageRecordedAt: null,
}

let factory: IDBFactory
const config = () => ({ indexedDB: factory, IDBKeyRange, now: () => new Date(at) })
beforeEach(() => { factory = new IDBFactory() })
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks() })

async function connections() {
  const [core, health, kitchen] = await Promise.all([openCore(config()), openHealth(config()), openKitchen(config())])
  return { core, health, kitchen }
}

async function native() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = factory.open('ritmo-health')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function inject(db: IDBDatabase, row: object) {
  return new Promise<void>((resolve, reject) => {
    const tx = db.transaction('drafts', 'readwrite')
    tx.oncomplete = () => resolve()
    tx.onabort = () => reject(tx.error)
    tx.objectStore('drafts').add(row)
  })
}

describe('contratos y repositorios de borradores', () => {
  it('guarda y recupera los seis formularios incompletos en su base', async () => {
    const { core, health, kitchen } = await connections()
    const inputs: DraftInput<Exclude<DraftInput['formKey'], 'dietary_preferences'>>[] = [
      personal,
      { id: uuid(3), profileId, formKey: 'goals', payload: { goals: [{ id: uuid(25), targetValue: 80 }] },
        baseRevisions: { profile: null, goals: { [uuid(25)]: null } } },
      { id: uuid(4), profileId, formKey: 'fasting_preferences', payload: { mode: 'habitual' },
        baseRevisions: { profile: null, record: null } },
      { id: uuid(5), profileId, formKey: 'health_profile', payload: { notes: null },
        baseRevisions: { profile: null, record: null } },
      { id: uuid(6), profileId, formKey: 'routine_preferences', payload: { usualWakeTime: '06:30' },
        baseRevisions: { profile: null, record: null } },
    ]
    for (const input of inputs) {
      const saved = await health.drafts.create(input)
      expect(saved).toEqual({ ...input, schemaVersion: 1, revision: 1, createdAt: at, updatedAt: at })
      expect(await health.drafts.get(profileId, input.formKey)).toEqual(saved)
    }
    expect(await kitchen.drafts.get(profileId, 'dietary_preferences')).toBeNull()
    const dietary = await kitchen.drafts.create(diet)
    expect(await kitchen.drafts.get(profileId, 'dietary_preferences')).toEqual(dietary)
    // @ts-expect-error El dominio culinario no es una operación de Health.
    await expect(health.drafts.create(diet)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
    // @ts-expect-error El dominio personal no es una operación de Kitchen.
    await expect(kitchen.drafts.get(profileId, 'personal_profile')).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
    await expect(core.preferences.get(profileId)).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(health.profiles.get(profileId)).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await expect(kitchen.dietaryPreferences.get(profileId)).rejects.toMatchObject({ code: 'NOT_FOUND' })
    expect(await factory.databases()).toEqual(expect.arrayContaining([
      { name: 'ritmo-core', version: 10 }, { name: 'ritmo-health', version: 20 }, { name: 'ritmo-kitchen', version: 20 },
    ]))
  })

  it('rechaza campos ajenos, contradicciones, revisiones ausentes y objetivos sin referencias', async () => {
    const health = await openHealth(config())
    const bad = [
      { ...personal, payload: { email: 'synthetic-invalid' } },
      { ...personal, profileId: 'bad' },
      { ...personal, payload: { sexForCalculations: 'unknown' } },
      { ...personal, payload: { ageYears: 21, ageRecordedAt: null } },
      { ...personal, payload: { initialMeasurement: { id: uuid(40), value: 80 } } },
      { ...personal, baseRevisions: {} },
      { ...personal, baseRevisions: { profile: 0 } },
      { ...personal, formKey: 'routine_preferences', payload: { metricsHidden: true }, baseRevisions: { profile: null, record: null } },
      { ...personal, formKey: 'fasting_preferences', payload: { mode: 'disabled', fastingMinutes: 720 },
        baseRevisions: { profile: null, record: null } },
      { ...personal, formKey: 'goals', payload: { goals: [{ id: uuid(4), type: 'hydration', targetUnit: 'kg' }] },
        baseRevisions: { profile: null, goals: { [uuid(4)]: null } } },
      { ...personal, formKey: 'goals', payload: { goals: [{ id: uuid(4) }] },
        baseRevisions: { profile: null, goals: {} } },
    ]
    for (const input of bad) {
      await expect(health.drafts.create(input as typeof personal)).rejects.toMatchObject({
        code: 'VALIDATION_ERROR', message: expect.not.stringContaining('synthetic-invalid'),
      })
    }
    const weight = { ...personal, payload: { initialMeasurement: { id: uuid(40), value: 80 } },
      baseRevisions: { profile: null, measurement: { id: uuid(40), revision: null } } }
    expect(await health.drafts.create(weight)).toMatchObject({ payload: weight.payload })
  })

  it('protege unicidad, revisiones y descarte de otra conexión, incluso tras recreación', async () => {
    const [first, second] = await Promise.all([openHealth(config()), openHealth(config())])
    const saved = await first.drafts.create(personal)
    await expect(second.drafts.create({ ...personal, id: uuid(10) })).rejects.toMatchObject({ code: 'CONFLICT' })
    const result = await Promise.allSettled([
      first.drafts.update(saved, { ...personal, payload: { displayName: 'Uno' } }),
      second.drafts.update(saved, { ...personal, payload: { displayName: 'Dos' } }),
    ])
    expect(result.filter(item => item.status === 'fulfilled')).toHaveLength(1)
    expect(result.find(item => item.status === 'rejected')).toMatchObject({ reason: { code: 'CONFLICT' } })
    const current = (await first.drafts.get(profileId, 'personal_profile'))!
    expect(current).toMatchObject({ revision: 2, createdAt: at, updatedAt: at, id: saved.id })
    await expect(second.drafts.discard(profileId, 'personal_profile', saved)).rejects.toMatchObject({ code: 'CONFLICT' })
    await expect(first.drafts.update(current, { ...personal, baseRevisions: { profile: 1 } })).rejects.toMatchObject({ code: 'CONFLICT' })
    await second.drafts.discard(profileId, 'personal_profile', current)
    const replacement = await first.drafts.create({ ...personal, id: uuid(11) })
    await expect(second.drafts.discard(profileId, 'personal_profile', saved)).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(await second.drafts.get(profileId, 'personal_profile')).toEqual(replacement)
  })

  it('inspecciona y conserva filas corruptas e incompatibles, incluso sin clave secundaria', async () => {
    const health = await openHealth(config())
    const raw = await native()
    const metadata = { revision: 1, createdAt: at, updatedAt: at }
    const future = { ...personal, ...metadata, schemaVersion: 2 }
    const corrupt = { ...personal, ...metadata, id: uuid(23), profileId: uuid(30), schemaVersion: 1, payload: { secret: 'synthetic' } }
    await inject(raw, future)
    await inject(raw, corrupt)
    await inject(raw, { id: uuid(24), schemaVersion: 1 })
    await expect(health.drafts.get(profileId, 'personal_profile')).rejects.toMatchObject({ code: 'SCHEMA_INCOMPATIBLE' })
    await expect(health.drafts.discard(profileId, 'personal_profile', future)).rejects.toMatchObject({ code: 'SCHEMA_INCOMPATIBLE' })
    await expect(health.drafts.get(uuid(30), 'personal_profile')).rejects.toMatchObject({
      code: 'VALIDATION_ERROR', message: expect.not.stringContaining('synthetic'),
    })
    await expect(health.drafts.update(corrupt, { ...personal, id: corrupt.id, profileId: corrupt.profileId })).rejects
      .toMatchObject({ code: 'VALIDATION_ERROR' })
    expect(await health.checkIntegrity()).toContainEqual({ table: 'drafts', checked: 3, invalid: 3 })
    const rows = await new Promise<unknown[]>((resolve, reject) => {
      const request = raw.transaction('drafts').objectStore('drafts').getAll()
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    expect(rows).toEqual([future, corrupt, { id: uuid(24), schemaVersion: 1 }])
    raw.close()
  })
})

describe('sesiones de borradores', () => {
  it('recupera el UUID de onboarding tras cerrar, sin crear un perfil, y detecta una aparición posterior', async () => {
    const first = await connections()
    const session = await openDraftSession(first.health.drafts, first, profileId, 'personal_profile')
    session.edit(personal)
    await session.flush()
    first.health.close()
    first.core.close()
    first.kitchen.close()
    const second = await connections()
    expect(await onboardingCandidates(second.health, second.kitchen)).toEqual([profileId])
    const recovered = await openDraftSession(second.health.drafts, second, profileId, 'personal_profile')
    expect(recovered.snapshot()).toMatchObject({ status: 'recovered', persisted: { id: personal.id, profileId, payload: personal.payload } })
    await expect(second.health.profiles.get(profileId)).rejects.toMatchObject({ code: 'NOT_FOUND' })
    await second.health.profiles.create(profile)
    expect(await onboardingCandidates(second.health, second.kitchen)).toEqual([])
    const conflict = await openDraftSession(second.health.drafts, second, profileId, 'personal_profile')
    expect(conflict.snapshot()).toMatchObject({ status: 'conflict', errorCode: 'CONFLICT' })
    expect(await second.health.drafts.get(profileId, 'personal_profile')).toMatchObject({ revision: 1 })
  })

  it('separa preferencias provisionales de las de Core y comprueba la revisión definitiva', async () => {
    const db = await connections()
    await db.health.profiles.create(profile)
    await db.core.preferences.create({ profileId, routineType: null, metricsHidden: false,
      usualSleepTime: null, usualWakeTime: null, usualMealCount: null })
    const routine: DraftInput<'routine_preferences'> = {
      id: uuid(3), profileId, formKey: 'routine_preferences', payload: { usualMealCount: 3 },
      baseRevisions: { profile: 1, record: 1 },
    }
    await db.health.drafts.create(routine)
    expect((await db.core.preferences.get(profileId)).usualMealCount).toBeNull()
    await db.core.preferences.update(profileId, 1, { usualMealCount: 2 })
    const editor = await openDraftSession(db.health.drafts, db, profileId, 'routine_preferences')
    editor.edit({ ...routine, payload: { usualMealCount: 4 } })
    await expect(editor.flush()).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(editor.snapshot()).toMatchObject({
      status: 'conflict', pending: { payload: { usualMealCount: 4 } }, persisted: { payload: { usualMealCount: 3 } },
    })
  })

  it('conserva cambios locales cuando otra sesión ya guardó el mismo borrador', async () => {
    const db = await connections()
    await db.health.drafts.create(personal)
    const first = await openDraftSession(db.health.drafts, db, profileId, 'personal_profile')
    const second = await openDraftSession(db.health.drafts, db, profileId, 'personal_profile')
    first.edit({ ...personal, payload: { displayName: 'Primero' } })
    second.edit({ ...personal, payload: { displayName: 'Segundo' } })
    await first.flush()
    await expect(second.flush()).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(second.snapshot()).toMatchObject({ status: 'conflict', pending: { payload: { displayName: 'Segundo' } } })
    const reopened = await openDraftSession(db.health.drafts, db, profileId, 'personal_profile')
    expect(reopened.snapshot()).toMatchObject({ status: 'recovered', persisted: { payload: { displayName: 'Primero' } } })
    expect(second.hasChanges()).toBe(true)
  })

  it('aplica debounce de 750 ms y permite adelantar el guardado en navegación y segundo plano', async () => {
    const db = await connections()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const editor = await openDraftSession(db.health.drafts, db, profileId, 'personal_profile')
    let saved!: () => void
    const complete = new Promise<void>(resolve => { saved = resolve })
    const create = db.health.drafts.create
    const spy = vi.spyOn(db.health.drafts, 'create').mockImplementation(async input => {
      const result = await create(input)
      saved()
      return result
    })
    editor.edit(personal)
    await vi.advanceTimersByTimeAsync(700)
    editor.edit({ ...personal, payload: { displayName: 'Segundo' } })
    await vi.advanceTimersByTimeAsync(749)
    expect(spy).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    await complete
    await editor.flush()
    expect(spy).toHaveBeenCalledTimes(1)
    expect(editor.snapshot()).toMatchObject({ status: 'saved', persisted: { payload: { displayName: 'Segundo' } } })

    editor.edit({ ...personal, payload: { displayName: 'Navegación' } })
    await editor.beforeNavigation()
    expect(editor.hasChanges()).toBe(false)
    const document = Object.assign(new EventTarget(), { visibilityState: 'hidden' as const })
    const detach = editor.bindBackgroundFlush(document)
    const updated = Promise.withResolvers<void>()
    const update = db.health.drafts.update
    vi.spyOn(db.health.drafts, 'update').mockImplementationOnce(async (revision, input) => {
      const result = await update(revision, input)
      updated.resolve()
      return result
    })
    editor.edit({ ...personal, payload: { displayName: 'Oculto' } })
    document.dispatchEvent(new Event('visibilitychange'))
    await updated.promise
    await editor.flush()
    detach()
    expect(editor.snapshot()).toMatchObject({ status: 'saved', persisted: { revision: 3, payload: { displayName: 'Oculto' } } })
  })

  it('serializa flush, conserva la edición más reciente y conserva el guardado previo si falla la cuota', async () => {
    const db = await connections()
    const editor = await openDraftSession(db.health.drafts, db, profileId, 'personal_profile')
    const started = Promise.withResolvers<void>()
    const proceed = Promise.withResolvers<void>()
    const create = db.health.drafts.create
    vi.spyOn(db.health.drafts, 'create').mockImplementationOnce(async input => {
      started.resolve()
      await proceed.promise
      return create(input)
    })
    editor.edit(personal)
    const first = editor.flush()
    await started.promise
    expect(editor.snapshot().status).toBe('saving')
    editor.edit({ ...personal, payload: { displayName: 'Nuevo' } })
    const second = editor.flush()
    proceed.resolve()
    await Promise.all([first, second])
    expect(editor.snapshot()).toMatchObject({ status: 'saved', persisted: { revision: 2, payload: { displayName: 'Nuevo' } } })

    const raw = await native()
    const tx = raw.transaction('drafts')
    const store = tx.objectStore('drafts')
    const put = vi.spyOn(Object.getPrototypeOf(store) as IDBObjectStore, 'put').mockImplementationOnce(() => {
      throw new DOMException('synthetic quota detail', 'QuotaExceededError')
    })
    editor.edit({ ...personal, payload: { displayName: 'Pendiente' } })
    await expect(editor.flush()).rejects.toMatchObject({
      code: 'QUOTA_EXCEEDED', message: expect.not.stringContaining('synthetic quota detail'),
    })
    put.mockRestore()
    expect(editor.snapshot()).toMatchObject({ status: 'error', pending: { payload: { displayName: 'Pendiente' } } })
    expect(await db.health.drafts.get(profileId, 'personal_profile')).toMatchObject({ revision: 2, payload: { displayName: 'Nuevo' } })
    await editor.flush()
    expect(editor.snapshot()).toMatchObject({ status: 'saved', persisted: { revision: 3 } })
    raw.close()
  })
})

describe('descarte de una sesión de borrador', () => {
  it('mantiene la edición pendiente si falla el borrado y permite guardarla al navegar', async () => {
    const db = await connections()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await db.health.drafts.create(personal)
    const editor = await openDraftSession(db.health.drafts, db, profileId, 'personal_profile')
    const newer = { ...personal, payload: { displayName: 'Edición aún en memoria' } }
    editor.edit(newer)
    vi.spyOn(db.health.drafts, 'discard').mockRejectedValueOnce(new DOMException('Falló el borrado', 'UnknownError'))
    await expect(editor.discard()).rejects.toMatchObject({ code: 'TRANSACTION_FAILED' })
    expect(editor.snapshot().pending).toEqual(newer)
    expect(await db.health.drafts.get(profileId, 'personal_profile')).toMatchObject({ revision: 1 })
    await editor.beforeNavigation()
    expect(await db.health.drafts.get(profileId, 'personal_profile'))
      .toMatchObject({ revision: 2, payload: newer.payload })
  })

  it('cancela el debounce y espera la última revisión de una escritura en curso', async () => {
    const db = await connections()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await db.health.drafts.create(personal)
    const started = Promise.withResolvers<void>()
    const resume = Promise.withResolvers<void>()
    const update = db.health.drafts.update
    const written = vi.spyOn(db.health.drafts, 'update').mockImplementationOnce(async (expected, input) => {
      started.resolve()
      await resume.promise
      return update(expected, input)
    })
    const removed = vi.spyOn(db.health.drafts, 'discard')
    const editor = await openDraftSession(db.health.drafts, db, profileId, 'personal_profile')
    editor.edit({ ...personal, payload: { displayName: 'Escritura en curso' } })
    await vi.advanceTimersByTimeAsync(750)
    await started.promise
    editor.edit({ ...personal, payload: { displayName: 'Edición en espera' } })
    // The second timer registers behind the write already in progress.
    await vi.advanceTimersByTimeAsync(750)
    const discard = editor.discard()
    expect(removed).not.toHaveBeenCalled()
    resume.resolve()
    await discard
    await vi.advanceTimersByTimeAsync(750)

    expect(written).toHaveBeenCalledOnce()
    expect(removed).toHaveBeenCalledWith(profileId, 'personal_profile', expect.objectContaining({ revision: 2 }))
    expect(await db.health.drafts.get(profileId, 'personal_profile')).toBeNull()
  })

  it('espera el borrado antes de liberar el guardado de navegación y el segundo plano', async () => {
    const db = await connections()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    await db.health.drafts.create(personal)
    const editor = await openDraftSession(db.health.drafts, db, profileId, 'personal_profile')
    const started = Promise.withResolvers<void>()
    const resume = Promise.withResolvers<void>()
    const remove = db.health.drafts.discard
    const removed = vi.spyOn(db.health.drafts, 'discard').mockImplementationOnce(async (...args) => {
      started.resolve()
      await resume.promise
      return remove(...args)
    })
    const written = vi.spyOn(db.health.drafts, 'update')
    const document = Object.assign(new EventTarget(), { visibilityState: 'hidden' as const })
    const detach = editor.bindBackgroundFlush(document)
    try {
      editor.edit({ ...personal, payload: { displayName: 'Edición a descartar' } })
      const discard = editor.discard()
      await started.promise
      expect(editor.discard()).toBe(discard)
      expect(() => editor.edit(personal)).toThrow(expect.objectContaining({ code: 'CONFLICT' }))
      const navigated = vi.fn()
      const navigation = editor.beforeNavigation().then(navigated)
      document.dispatchEvent(new Event('visibilitychange'))
      await vi.advanceTimersByTimeAsync(1500)
      expect(navigated).not.toHaveBeenCalled()
      expect(written).not.toHaveBeenCalled()
      resume.resolve()
      await Promise.all([discard, navigation])
      expect(navigated).toHaveBeenCalledOnce()
      expect(removed).toHaveBeenCalledOnce()
      expect(await db.health.drafts.get(profileId, 'personal_profile')).toBeNull()
      expect(editor.snapshot()).toMatchObject({ pending: null, persisted: null })
    } finally {
      resume.resolve()
      detach()
    }
  })

  it('conserva la revisión de otra sesión y la edición local si falla el CAS de descarte', async () => {
    const db = await connections()
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const first = await db.health.drafts.create(personal)
    const editor = await openDraftSession(db.health.drafts, db, profileId, 'personal_profile')
    const local = { ...personal, payload: { displayName: 'Edición local' } }
    editor.edit(local)
    const other = await db.health.drafts.update(first, { ...personal, payload: { displayName: 'Edición en otra sesión' } })

    await expect(editor.discard()).rejects.toMatchObject({ code: 'CONFLICT' })
    await vi.advanceTimersByTimeAsync(750)
    expect(editor.snapshot()).toMatchObject({ status: 'conflict', pending: local })
    expect(await db.health.drafts.get(profileId, 'personal_profile')).toEqual(other)
  })
})
