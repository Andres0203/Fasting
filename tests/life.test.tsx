// @vitest-environment node
import { expect, it } from 'vitest'
import type { JournalEntry } from '../apps/fasting/src/data/schemas/journal'
import type { KitchenRecord } from '../apps/fasting/src/data/schemas/kitchen'
import { defaultSettings, type LifeRecord } from '../apps/fasting/src/data/schemas/life'
import { reviewDue } from '../apps/fasting/src/domain/life/constancy'
import { lifeState, type LifeInput } from '../apps/fasting/src/domain/life/engine'
import { insights } from '../apps/fasting/src/domain/life/insights'
import { companionMessage, type Moment } from '../apps/fasting/src/domain/life/messages'
import { levelStart, rules } from '../apps/fasting/src/domain/life/rules'

// Monday 2026-03-30; "ago" counts back from the Sunday that ends that week.
const today = '2026-04-05'
const at = (ago: number, hour = 13) => new Date(2026, 3, 5 - ago, hour).toISOString()
const base = (instant: string) => ({ id: crypto.randomUUID(), revision: 1, createdAt: instant, updatedAt: instant, at: instant, notes: null })
const meal = (ago: number): JournalEntry => ({ ...base(at(ago)), kind: 'meal', type: null, description: 'Sopa', portion: null, kcalMin: null, kcalMax: null, items: [] })
const water = (ago: number, volumeMl: number): JournalEntry => ({ ...base(at(ago, 9)), kind: 'beverage', type: 'water', volumeMl })
const lifeRow = (fields: object, instant = at(0)) => ({ id: crypto.randomUUID(), revision: 1, createdAt: instant, updatedAt: instant, ...fields }) as LifeRecord
const settings = (changes: object, instant = at(30)) => lifeRow({ ...defaultSettings, kind: 'settings', ...changes }, instant)
const input = (changes: Partial<LifeInput>): LifeInput => ({ entries: [], kitchen: [], life: [], hydrationGoalMl: 1600, today, ...changes })
const state = (changes: Partial<LifeInput>) => lifeState(input(changes))

it('la experiencia sale de los registros: no se duplica y se corrige al editar o borrar', () => {
  const entries = [meal(0), meal(0)]
  expect(state({ entries }).xp).toBe(2 * rules.meal.xp)
  expect(state({ entries: [...entries, ...entries] }).xp).toBe(2 * rules.meal.xp)
  expect(state({ entries }).xp).toBe(state({ entries }).xp)
  expect(state({ entries: entries.slice(1) }).xp).toBe(rules.meal.xp)
  expect(new Set(state({ entries }).events.map(row => row.id)).size).toBe(2)
})

it('pone límites: repetir no suma sin fin y beber de más no da más', () => {
  expect(state({ entries: Array.from({ length: 20 }, () => meal(0)) }).xp).toBe(4 * rules.meal.xp)
  expect(state({ entries: [water(0, 1600)] }).xp).toBe(rules.hydration.xp)
  expect(state({ entries: [water(0, 1600), water(0, 5000)] }).xp).toBe(rules.hydration.xp)
  expect(state({ entries: [water(0, 1500)] }).xp).toBe(0)
  // A very high personal goal does not have to be reached.
  expect(state({ entries: [water(0, 3000)], hydrationGoalMl: 6000 }).xp).toBe(rules.hydration.xp)
  expect(state({ entries: [water(0, 3000)], hydrationGoalMl: null }).xp).toBe(0)
})

it('no premia pesarse ni marcar días, y no quita nada por no usar la app', () => {
  const weight: JournalEntry = { ...base(at(0)), kind: 'weight', value: 80 }
  expect(state({ entries: [weight] })).toMatchObject({ xp: 0, constancy: { done: 0 } })
  expect(Object.keys(rules)).not.toContain('fasting')
  const old = [meal(60)]
  expect(state({ entries: old }).xp).toBe(rules.meal.xp)
  expect(state({ entries: old, today: '2027-01-01' }).xp).toBe(rules.meal.xp)
})

it('volver después de unos días se reconoce, sin poder repetirlo a propósito', () => {
  expect(state({ entries: [meal(5), meal(0)] }).events.filter(row => row.rule === 'comeback')).toHaveLength(1)
  expect(state({ entries: [meal(3), meal(0)] }).events.filter(row => row.rule === 'comeback')).toHaveLength(0)
  expect(state({ entries: [meal(12), meal(8), meal(4), meal(0)] }).events.filter(row => row.rule === 'comeback')).toHaveLength(1)
})

it('constancia flexible: meta propia, días de descanso y sin rachas', () => {
  const five = [6, 5, 3, 1, 0].map(meal)
  expect(state({ entries: five }).constancy).toMatchObject({ done: 5, target: 4, met: true, weeksMet: 1 })
  const two = [meal(6), meal(5)]
  expect(state({ entries: two }).constancy.met).toBe(false)
  const rest = [3, 2, 1, 0].map(ago => lifeRow({ kind: 'pause', date: `2026-04-0${5 - ago}`, reason: 'rest' }))
  expect(state({ entries: two, life: [...rest, settings({ weeklyGoal: 5 })] }).constancy).toMatchObject({ target: 3, met: false })
  expect(state({ entries: [...two, meal(4)], life: rest }).constancy).toMatchObject({ target: 3, met: true })
})

it('lo conseguido se queda, y reiniciar empieza de cero sin tocar los registros', () => {
  const first = state({ entries: [meal(0)] })
  expect(first.pending).toEqual(['first-meal'])
  expect(first.garden).toMatchObject({ stage: 0, items: [] })
  const kept = first.pending.map(key => lifeRow({ kind: 'unlock', key }))
  expect(state({ life: kept }).unlocked.has('first-meal')).toBe(true)
  expect(levelStart(2)).toBe(100)
  const entries = [meal(2), meal(1)]
  expect(state({ entries, life: [settings({ since: at(0) })] })).toMatchObject({ xp: 0, level: 1 })
  expect(entries).toHaveLength(2)
})

it('el compañero distingue lo observado, respeta el área apagada y nunca presiona', () => {
  const hungry = (ago: number): JournalEntry => ({ ...base(at(ago, 22)), kind: 'mood', hunger: 5, anxiety: null,
    emotion: null, context: null, foods: null, triggers: [], strategy: null, outcome: null })
  const nights = [1, 2, 3].map(hungry)
  expect(insights(nights, [], today)).toEqual([{ id: 'night-hunger', kind: 'pattern', detail: '' }])
  const off = [{ ...base(at(0)), kind: 'learning', enabled: true, off: ['appetite'] }] as unknown as KitchenRecord[]
  expect(insights(nights, off, today)).toEqual([])

  const moment: Moment = { personality: 'calm', today, away: 0, pause: null, weekMet: true, everRecorded: true, insights: [], earned: 10 }
  expect(companionMessage(moment).mood).toBe('happy')
  // A hard moment is accompanied, not celebrated.
  expect(companionMessage({ ...moment, insights: [{ id: 'hard-moment', kind: 'fact', detail: '' }] }).mood).toBe('caring')
  expect(companionMessage({ ...moment, earned: 0, away: 5 }).mood).toBe('welcome')
  for (const personality of ['calm', 'playful', 'direct', 'minimal'] as const) {
    for (const away of [0, 9]) {
      const { text } = companionMessage({ ...moment, personality, away, earned: 0, weekMet: false })
      expect(text).not.toMatch(/perdiste|fallaste|triste|hambriento|racha|quema|compensa/i)
    }
  }
})

it('el jardín crece con lo acumulado y no se marchita al borrar', () => {
  const entries = Array.from({ length: 26 }, (_, ago) => meal(ago))
  const grown = state({ entries })
  expect(grown.level).toBeGreaterThanOrEqual(3)
  expect(grown.garden.stage).toBe(1)
  expect(grown.garden.items).toEqual(expect.arrayContaining(['flowers', 'tree']))
  const life = grown.pending.map(key => lifeRow({ kind: 'unlock', key }))
  expect(state({ life }).garden).toEqual(grown.garden)
  expect(state({ life }).level).toBe(1)
})

it('propone sin insistir: sugerencias por turnos, silencio pedido y reflexión al cerrar la semana', () => {
  const night = (hours: number): JournalEntry => ({ ...base(at(0, 9)), kind: 'sleep', bedAt: new Date(2026, 3, 5, 9 - hours).toISOString(), quality: null })
  expect(insights([night(5)], [], today).map(row => row.id)).toEqual(['short-sleep'])
  expect(insights([night(8)], [], today)).toEqual([])
  const cooked = (ago: number) => ({ ...base(at(ago)), kind: 'cooked', title: 'Sopa', date: `2026-04-0${5 - ago}`,
    ingredients: [], rating: null, satiety: 'hungry', minutes: null, changes: '' }) as unknown as KitchenRecord
  expect(insights([], [cooked(1), cooked(2)], today).map(row => row.id)).toEqual(['not-filling'])

  const quiet = lifeRow({ kind: 'quiet', topic: 'short-sleep', date: today })
  expect(state({ life: [quiet] }).quieted.has('short-sleep')).toBe(true)
  expect(state({ life: [quiet], today: '2026-05-20' }).quieted.size).toBe(0)

  expect(reviewDue(today, 3, false)).toBe(true)
  expect(reviewDue(today, 3, true)).toBe(false)
  expect(reviewDue('2026-04-01', 3, false)).toBe(false)
  const moment: Moment = { personality: 'calm', today, away: 0, pause: null, weekMet: false, everRecorded: true, insights: [], earned: 0, review: true }
  expect(companionMessage(moment)).toMatchObject({ reflect: true })
})
