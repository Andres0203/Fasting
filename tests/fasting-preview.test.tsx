// @vitest-environment node
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { openFastingPreview } from '../apps/fasting/src/domain/fasting/preview'
import { clockLabel, fastingProgress, spanLabel, startProblem } from '../apps/fasting/src/domain/fasting/timer'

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
  expect(startProblem(Number.NaN, start, null)).not.toBeNull()
  expect(startProblem(start + 1, start, null)).not.toBeNull()
  expect(startProblem(start - 1, start, session.startedAt)).not.toBeNull()
  expect(startProblem(start, start, session.startedAt)).toBeNull()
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
    await expect(store.cancel(active!.id, 1)).rejects.toMatchObject({ code: 'CONFLICT' })
    expect((await store.read()).active).toMatchObject({ revision: 2, targetMinutes: 720 })

    time += HOUR
    await store.finish(active!.id, 2)
    await store.start(840)
    const next = (await store.read()).active!
    // The corrected start cannot overlap the previous record.
    await expect(store.correctStart(next.id, 1, time - 1)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
    await store.cancel(next.id, 1)
    const state = await store.read()
    expect(state.active).toBeNull()
    expect(state.history).toHaveLength(1)
  } finally {
    store.close()
    other.close()
  }
})
