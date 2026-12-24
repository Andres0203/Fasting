// @vitest-environment node
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { journalEntrySchema, type EntryOf, type JournalInput } from '../apps/fasting/src/data/schemas/journal'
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
      { kind: 'meal', type: null, description: '', portion: null, kcalMin: null, kcalMax: null, at, notes: null },
      {
        kind: 'mood', hunger: null, anxiety: null, emotion: null, context: null, foods: null,
        triggers: [], strategy: null, outcome: null, at, notes: null,
      },
      { kind: 'digestion', symptoms: [], intensity: 3, durationMinutes: null, bristol: null, mealId: null, at, notes: null },
      { kind: 'digestion', symptoms: ['none', 'gas'], intensity: null, durationMinutes: null, bristol: null, mealId: null, at, notes: null },
    ]
    for (const input of invalid) await expect(store.save(input, null)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })

    const beverages = (await store.read()).entries.filter((row): row is EntryOf<'beverage'> => row.kind === 'beverage')
    expect(hydrationTotals(beverages, localDay(at))).toMatchObject({ water: 500, total: 650 })
    await store.remove({ id: row.id, revision: 2 })
    expect((await store.read()).entries).toHaveLength(2)
    await store.save({ kind: 'meal', type: null, description: 'Sopa', portion: null, kcalMin: null, kcalMax: null, at, notes: null }, null)
    expect((await store.read()).entries.find(entry => entry.kind === 'meal')).toMatchObject({ description: 'Sopa', type: null })

    const soup = (await store.read()).entries.find(entry => entry.kind === 'meal')!
    await store.save({
      kind: 'digestion', symptoms: ['diarrhea'], intensity: 5, durationMinutes: null, bristol: 6,
      mealId: soup.id, at, notes: null,
    }, null)
    await store.remove({ id: soup.id, revision: 1 })
    const reaction = (await store.read()).entries.find(entry => entry.kind === 'digestion')!
    expect(reaction).toMatchObject({ mealId: null, symptoms: ['diarrhea'] })
    await store.remove({ id: reaction.id, revision: 1 })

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

it('lee las observaciones guardadas antes de vincularlas a comidas', () => {
  const stored = {
    id: '00000000-0000-4000-8000-000000000001', kind: 'digestion', symptoms: ['gas'], intensity: null,
    durationMinutes: null, bristol: null, notes: null, at, revision: 1, createdAt: at, updatedAt: at,
  }
  expect(journalEntrySchema.parse(stored)).toMatchObject({ mealId: null })
})

it('lee las comidas guardadas antes de tener calorías y rechaza un rango invertido', () => {
  const stored = {
    id: '00000000-0000-4000-8000-000000000002', kind: 'meal', type: null, description: 'Sopa', portion: null,
    notes: null, at, revision: 1, createdAt: at, updatedAt: at,
  }
  expect(journalEntrySchema.parse(stored)).toMatchObject({ kcalMin: null, kcalMax: null })
  expect(journalEntrySchema.safeParse({ ...stored, kcalMin: 300, kcalMax: 100 }).success).toBe(false)
})

it('resume el día sin mezclar otros días ni puntuar lo registrado', async () => {
  const { daySummary } = await import('../apps/fasting/src/domain/journal/summary')
  const at = new Date(2030, 0, 10, 12).toISOString()
  const before = new Date(2030, 0, 9, 12).toISOString()
  const rows = [
    { kind: 'meal', at, kcalMin: 300, kcalMax: 400 },
    { kind: 'meal', at, kcalMin: null, kcalMax: null },
    { kind: 'meal', at: before, kcalMin: 900, kcalMax: 900 },
    { kind: 'beverage', at, volumeMl: 250 },
    { kind: 'digestion', at, symptoms: ['none'] },
    { kind: 'digestion', at, symptoms: ['gas'] },
    { kind: 'mood', at, hunger: 4, anxiety: null },
  ] as unknown as Parameters<typeof daySummary>[0]
  expect(daySummary(rows, '2030-01-10')).toMatchObject({
    meals: 2, kcal: { min: 300, max: 400, meals: 1 }, drinksMl: 250, symptoms: ['gas'], hunger: 4, anxiety: null,
  })
  expect(daySummary([], '2030-01-10')).toMatchObject({ meals: 0, kcal: null, drinksMl: 0, symptoms: [] })
})

it('promedia la semana solo con los días registrados y las horas alrededor de medianoche', async () => {
  const { periodSummary, usualTime } = await import('../apps/fasting/src/domain/journal/summary')
  const { backupReminder } = await import('../apps/fasting/src/domain/backup/reminder')
  const at = (day: number, hour: number) => new Date(2030, 0, day, hour).toISOString()
  expect(usualTime([at(1, 23), at(2, 1)])).toBe('00:00')
  const rows = [
    { kind: 'meal', at: at(10, 8), kcalMin: 200, kcalMax: 300 },
    { kind: 'meal', at: at(10, 20), kcalMin: null, kcalMax: null },
    { kind: 'sleep', at: at(10, 6), bedAt: at(9, 22), quality: null },
    { kind: 'meal', at: at(8, 10), kcalMin: 400, kcalMax: 500 },
    { kind: 'meal', at: at(1, 10), kcalMin: 900, kcalMax: 900 },
  ] as unknown as Parameters<typeof periodSummary>[0]
  expect(periodSummary(rows, [], '2030-01-10', 7)).toMatchObject({
    meals: 1.5, firstMeal: '09:00', kcal: { min: 300, max: 400 }, sleepMinutes: 480, bedTime: '22:00', drinksMl: null, fasts: 0,
  })
  expect(periodSummary(rows, [], '2030-01-10', 7).days.map(day => day.date)).toEqual(['2030-01-10', '2030-01-08'])
  const now = Date.parse(at(20, 12))
  expect(backupReminder(null, null, now)).toBeNull()
  expect(backupReminder(at(18, 12), null, now)).toBeNull()
  expect(backupReminder(at(1, 12), null, now)).toContain('Aún no')
  expect(backupReminder(at(1, 12), at(19, 12), now)).toBeNull()
  expect(backupReminder(at(1, 12), at(10, 12), now)).toContain('10 días')
})

it('envía para analizar solo lo acordado, sin peso, calorías, porciones ni notas', async () => {
  const { patternDays } = await import('../apps/fasting/src/domain/journal/patterns')
  const { patternsRequestSchema } = await import('../apps/fasting/src/data/schemas/patterns')
  const at = (hour: number) => new Date(2030, 0, 10, hour).toISOString()
  const rows = [
    { kind: 'meal', at: at(12), description: 'Arepa', portion: 'dos', kcalMin: 100, kcalMax: 200, notes: 'privado' },
    { kind: 'weight', at: at(7), value: 70 },
    { kind: 'mood', at: at(13), hunger: 3, anxiety: null, emotion: 'privado' },
    { kind: 'sleep', at: at(6), bedAt: new Date(2030, 0, 9, 23).toISOString(), quality: 4 },
  ] as unknown as Parameters<typeof patternDays>[0]
  const days = patternDays(rows, [], '2030-01-10')
  expect(patternsRequestSchema.parse({ days }).days).toEqual([{
    date: '2030-01-10', fastHours: null, meals: [{ time: '12:00', description: 'Arepa' }], drinksMl: 0,
    sleepHours: 7, bedTime: '23:00', wakeTime: '06:00', symptoms: [], hunger: 3, anxiety: null,
  }])
  expect(JSON.stringify(days)).not.toMatch(/privado|kcal|70|dos/)
})

it('reconoce una comida repetida sin tildes ni mayúsculas y conserva sus cifras', async () => {
  const { knownMeals, matchingMeals } = await import('../apps/fasting/src/domain/journal/known-meals')
  const meal = (day: number, description: string, kcalMin: number | null) =>
    ({ kind: 'meal', id: String(day), at: new Date(2030, 0, day).toISOString(), description, portion: null, kcalMin }) as never
  const rows = [meal(1, 'Caldo de costilla', 200), meal(2, 'caldo  de COSTILLA', null), meal(3, 'Arepa', 150)]
  expect(knownMeals(rows).map(found => [found.meal.kcalMin, found.times])).toEqual([[200, 2], [150, 1]])
  expect(matchingMeals(rows, 'costílla cal')).toHaveLength(1)
  expect(matchingMeals(rows, 'ar')).toHaveLength(0)
})
