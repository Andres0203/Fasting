// @vitest-environment node
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import type { EntryOf, JournalInput } from '../apps/fasting/src/data/schemas/journal'
import { openJournalPreview } from '../apps/fasting/src/domain/journal/preview'
import { hydrationTotals, lastHourMl, localDay, recommendedGoalMl, weightSummary } from '../apps/fasting/src/domain/journal/summary'

const time = Date.parse('2030-01-10T17:00:00.000Z')
const at = new Date(time).toISOString()
const water: JournalInput = { kind: 'beverage', type: 'water', volumeMl: 250, at, notes: null }

beforeEach(() => {
  vi.stubGlobal('indexedDB', new IDBFactory())
  vi.stubGlobal('IDBKeyRange', IDBKeyRange)
})
afterEach(() => vi.unstubAllGlobals())

it('guarda, edita y borra con revisión, y rechaza registros vacíos o futuros', async () => {
  const store = await openJournalPreview(() => time)
  try {
    await store.save(water, null)
    await store.save({ ...water, type: 'coffee', volumeMl: 150 }, null)
    await store.save({ kind: 'weight', value: 80.5, at, notes: null }, null)
    const [row] = (await store.read()).entries.filter(row => row.kind === 'beverage' && row.type === 'water')
    await store.save({ ...water, volumeMl: 500 }, { id: row.id, revision: 1 })
    await expect(store.save(water, { id: row.id, revision: 1 })).rejects.toMatchObject({ code: 'CONFLICT' })
    await expect(store.remove({ id: row.id, revision: 1 })).rejects.toMatchObject({ code: 'CONFLICT' })

    const invalid: JournalInput[] = [
      { ...water, volumeMl: 0 },
      { ...water, at: new Date(time + 1).toISOString() },
      { kind: 'weight', value: -1, at, notes: null },
      { kind: 'meal', type: null, description: '', portion: null, at, notes: null },
      {
        kind: 'mood', hunger: null, anxiety: null, emotion: null, context: null, foods: null,
        triggers: [], strategy: null, outcome: null, at, notes: null,
      },
      { kind: 'digestion', symptoms: [], intensity: 3, durationMinutes: null, bristol: null, at, notes: null },
    ]
    for (const input of invalid) await expect(store.save(input, null)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })

    const beverages = (await store.read()).entries.filter((row): row is EntryOf<'beverage'> => row.kind === 'beverage')
    expect(hydrationTotals(beverages, localDay(at))).toMatchObject({ water: 500, total: 650 })
    await store.remove({ id: row.id, revision: 2 })
    expect((await store.read()).entries).toHaveLength(2)
    await store.save({ kind: 'meal', type: null, description: 'Sopa', portion: null, at, notes: null }, null)
    expect((await store.read()).entries.find(entry => entry.kind === 'meal')).toMatchObject({ description: 'Sopa', type: null })

    expect((await store.read()).hydrationGoalMl).toBeUndefined()
    await store.setHydrationGoal(2000)
    expect((await store.read()).hydrationGoalMl).toBe(2000)
    await store.setHydrationGoal(null)
    expect((await store.read()).hydrationGoalMl).toBeNull()
    await store.useRecommendedGoal()
    expect((await store.read()).hydrationGoalMl).toBeUndefined()
    const now = Date.parse('2030-01-10T12:00:00Z')
    const sip = (at: string, volumeMl: number) => ({ at, volumeMl }) as Parameters<typeof lastHourMl>[0][number]
    expect(lastHourMl([sip('2030-01-10T11:00:00Z', 500), sip('2030-01-10T11:00:01Z', 300),
      sip('2030-01-10T12:00:00Z', 500), sip('2030-01-10T12:00:01Z', 900)], now)).toBe(800)
    expect([recommendedGoalMl('male'), recommendedGoalMl('female'), recommendedGoalMl(null)]).toEqual([2000, 1600, 1600])
  } finally {
    store.close()
  }
})

it('conserva el borrador al reabrir y descarta los obsoletos', async () => {
  const first = await openJournalPreview(() => time)
  const draft = { kind: 'beverage' as const, entryId: null, revision: null, values: { volume: '330' } }
  await first.saveDraft(draft)
  first.close()

  const store = await openJournalPreview(() => time)
  try {
    expect((await store.read()).drafts).toEqual([draft])
    // A quick add does not consume the open form.
    await store.save(water, null, true)
    expect((await store.read()).drafts).toEqual([draft])
    await store.save(water, null)
    expect((await store.read()).drafts).toEqual([])

    const [row] = (await store.read()).entries
    const editing = { ...draft, entryId: row.id, revision: row.revision }
    await store.saveDraft(editing)
    await store.remove({ id: row.id, revision: row.revision })
    expect((await store.read()).drafts).toEqual([])
    await store.saveDraft(editing)
    expect((await store.read()).drafts).toEqual([])
  } finally {
    store.close()
  }
})

it('resume el peso sin mezclar registros antiguos en el promedio reciente', () => {
  const row = (day: number, value: number) => ({ at: `2030-01-${String(day).padStart(2, '0')}T12:00:00.000Z`, value }) as EntryOf<'weight'>
  expect(weightSummary([])).toBeNull()
  expect(weightSummary([row(20, 80), row(18, 82), row(1, 90)])).toEqual({ latest: 80, average: 81, count: 2, change: -10 })
})
