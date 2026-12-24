// @vitest-environment node
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { openFastingPreview } from '../apps/fasting/src/domain/fasting/preview'
import { clockLabel, fastingProgress, spanLabel, timesProblem } from '../apps/fasting/src/domain/fasting/timer'

const HOUR = 3_600_000
let factory: IDBFactory
let time: number
const now = () => time

beforeEach(() => {
  factory = new IDBFactory()
  time = Date.parse('2030-01-10T02:00:00.000Z')
  vi.stubGlobal('indexedDB', factory)
  vi.stubGlobal('IDBKeyRange', IDBKeyRange)
})
afterEach(() => vi.unstubAllGlobals())

it('deriva transcurrido, restante y progreso de las marcas temporales', () => {
  const session = { startedAt: '2030-01-10T02:00:00.000Z', targetMinutes: 840 }
  const start = Date.parse(session.startedAt)
  expect(fastingProgress(session, start + 7 * HOUR)).toMatchObject({ elapsed: 7 * HOUR, remaining: 7 * HOUR, ratio: .5 })
  expect(fastingProgress(session, start + 30 * HOUR)).toMatchObject({ elapsed: 30 * HOUR, remaining: 0, ratio: 1 })
  // A clock moved backwards never shows negative time.
  expect(fastingProgress(session, start - HOUR)).toMatchObject({ elapsed: 0, remaining: 14 * HOUR, ratio: 0 })
  expect(fastingProgress(session, start).plannedEnd.toISOString()).toBe('2030-01-10T16:00:00.000Z')
  expect(clockLabel(26 * HOUR + 61_900)).toBe('26:01:01')
  expect(clockLabel(HOUR - 500, 'ceil')).toBe('01:00:00')
  expect(spanLabel(session.startedAt, '2030-01-10T16:05:59.000Z')).toBe('14 h 05 min')
  const earlier = [{ startedAt: '2030-01-09T00:00:00.000Z', endedAt: session.startedAt }]
  expect(timesProblem(Number.NaN, null, start, [])).not.toBeNull()
  expect(timesProblem(start + 1, null, start, [])).not.toBeNull()
  expect(timesProblem(start, start + 1, start, [])).not.toBeNull()
  expect(timesProblem(start, start - 1, start, [])).not.toBeNull()
  expect(timesProblem(start - 1, null, start, earlier)).not.toBeNull()
  expect(timesProblem(start, null, start, earlier)).toBeNull()
})

it('conserva el ayuno al reabrir, permite corregirlo y registra una finalización anticipada', async () => {
  const first = await openFastingPreview(now)
  await first.start(960)
  first.close()

  time += 5 * HOUR
  const store = await openFastingPreview(now)
  try {
    let { active } = await store.read()
    expect(active).toMatchObject({ startedAt: '2030-01-10T02:00:00.000Z', targetMinutes: 960, endedAt: null })
    await store.correctStart(active!.id, active!.revision, time - 6 * HOUR)
    active = (await store.read()).active
    await store.setTarget(active!.id, active!.revision, 720)
    active = (await store.read()).active
    await store.finish(active!.id, active!.revision)
    const state = await store.read()
    expect(state.active).toBeNull()
    expect(state.history).toHaveLength(1)
    expect(state.history[0]).toMatchObject({
      startedAt: '2030-01-10T01:00:00.000Z', endedAt: '2030-01-10T07:00:00.000Z', targetMinutes: 720,
    })
    expect((await factory.databases()).map(db => db.name)).toEqual(['ritmo-preview-fasting'])
  } finally {
    store.close()
  }
})

it('rechaza duplicados, revisiones antiguas y valores fuera de contrato sin alterar datos', async () => {
  const store = await openFastingPreview(now)
  const other = await openFastingPreview(now)
  try {
    await expect(store.start(1080)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
    const results = await Promise.allSettled([store.start(840), other.start(840)])
    expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1)
    const { active } = await store.read()
    await expect(store.correctStart(active!.id, 1, time + 1)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
    await other.setTarget(active!.id, 1, 720)
    await expect(store.finish(active!.id, 1)).rejects.toMatchObject({ code: 'CONFLICT' })
    await expect(store.remove(active!.id, 1)).rejects.toMatchObject({ code: 'CONFLICT' })
    expect((await store.read()).active).toMatchObject({ revision: 2, targetMinutes: 720 })

    time += HOUR
    await store.finish(active!.id, 2)
    await store.start(840)
    const next = (await store.read()).active!
    // The corrected start cannot overlap the previous record.
    await expect(store.correctStart(next.id, 1, time - 1)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
    await store.remove(next.id, 1)
    const state = await store.read()
    expect(state.active).toBeNull()
    expect(state.history).toHaveLength(1)
  } finally {
    store.close()
    other.close()
  }
})

it('finaliza con hora olvidada, deshace, edita y borra registros sin solaparlos', async () => {
  const store = await openFastingPreview(now)
  try {
    await store.start(840)
    const began = time
    time += 30 * HOUR
    let active = (await store.read()).active!
    await expect(store.finish(active.id, active.revision, time + 1)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
    await store.finish(active.id, active.revision, began + 14 * HOUR)
    let [record] = (await store.read()).history
    expect(record.endedAt).toBe(new Date(began + 14 * HOUR).toISOString())

    await store.resume(record.id, record.revision)
    active = (await store.read()).active!
    expect(active).toMatchObject({ id: record.id, endedAt: null, startedAt: record.startedAt })
    await store.finish(active.id, active.revision, began + 14 * HOUR)
    await store.start(720)
    const second = (await store.read()).active!
    record = (await store.read()).history[0]
    await expect(store.resume(record.id, record.revision)).rejects.toMatchObject({ code: 'CONFLICT' })
    await expect(store.correct(record.id, record.revision, began, time + 1)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
    await store.correct(record.id, record.revision, began - HOUR, began + 12 * HOUR)
    await expect(store.correct(record.id, record.revision, began, began + HOUR)).rejects.toMatchObject({ code: 'CONFLICT' })
    record = (await store.read()).history[0]
    expect(record).toMatchObject({ startedAt: new Date(began - HOUR).toISOString(), revision: 5 })
    await store.remove(record.id, record.revision)
    expect(await store.read()).toMatchObject({ history: [], active: { id: second.id } })
  } finally {
    store.close()
  }
})

it('recupera la corrección sin guardar y nunca conserva una obsoleta', async () => {
  const first = await openFastingPreview(now)
  await first.start(840)
  const { active } = await first.read()
  const draft = { kind: 'start' as const, sessionId: active!.id, revision: 1, start: '2030-01-09T20:00', end: '' }
  await first.saveDraft(draft)
  first.close()

  const store = await openFastingPreview(now)
  try {
    expect((await store.read()).draft).toMatchObject(draft)
    // Changing the duration keeps the correction.
    await store.setTarget(active!.id, 1, 720)
    expect((await store.read()).draft).toMatchObject({ ...draft, revision: 2 })
    await store.finish(active!.id, 2)
    expect((await store.read()).draft).toBeNull()
    await store.saveDraft(draft)
    expect((await store.read()).draft).toBeNull()
  } finally {
    store.close()
  }
})
