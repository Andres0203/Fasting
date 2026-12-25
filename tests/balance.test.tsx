// @vitest-environment node
import { expect, it } from 'vitest'
import type { JournalEntry } from '../apps/fasting/src/data/schemas/journal'
import { averageBalance, energyDays, missingForEstimate, restingRange, sign, tooLittle } from '../apps/fasting/src/domain/energy/balance'

const body = { sex: 'male' as const, heightCm: 175, age: 40 }
const today = '2026-03-30'
const at = (ago: number, hour: number) => new Date(2026, 2, 30 - ago, hour).toISOString()
const base = (instant: string) => ({ id: crypto.randomUUID(), revision: 1, createdAt: instant, updatedAt: instant, at: instant, notes: null })
const meal = (ago: number, kcalMin: number | null, kcalMax = kcalMin): JournalEntry => ({ ...base(at(ago, 13)), kind: 'meal', type: null,
  description: 'Almuerzo', portion: null, kcalMin, kcalMax, items: [] })
const complete = (ago: number): JournalEntry => ({ ...base(at(ago, 12)), kind: 'day' })
const weight: JournalEntry = { ...base(at(10, 7)), kind: 'weight', value: 90 }
const day = (entries: JournalEntry[]) => energyDays([weight, ...entries], body, today, 1)[0]

it('usa Mifflin-St Jeor con margen y cubre ambos sexos si no se declaró', () => {
  // 900 + 1093.75 - 200 = 1793.75, then +5 for men and -161 for women.
  expect(restingRange(body, 90)).toEqual({ low: 1798.75 * 0.95, high: 1798.75 * 1.05 })
  const unknown = restingRange({ ...body, sex: null }, 90)
  expect([unknown.low, unknown.high]).toEqual([1632.75 * 0.95, 1798.75 * 1.05])
})

it('solo calcula el balance de un día marcado y con todas las comidas estimadas', () => {
  expect(day([meal(0, 2000, 2400)]).balance).toBeNull()
  expect(day([meal(0, 2000), meal(0, null), complete(0)])).toMatchObject({ unknown: 1, intake: null, balance: null })
  const full = day([meal(0, 1500, 1700), complete(0)])
  expect(full.spend).toEqual({ low: 2050, high: 2640 })
  expect(full.balance).toEqual({ low: 350, high: 1140 })
  expect(sign(full.balance!)).toBe('deficit')
  expect(sign(day([meal(0, 2100, 2500), complete(0)]).balance!)).toBe('unclear')
})

it('el ejercicio suma su parte, sin contar dos veces el reposo', () => {
  const run: JournalEntry = { ...base(at(0, 8)), kind: 'activity', type: 'walk', minutes: 60, effort: 'moderate' }
  const plain = day([]).spend!
  const moved = day([run]).spend!
  expect(moved.low - plain.low).toBe(270)
  expect(moved.high - plain.high).toBe(450)
})

it('el promedio pide tres días y comer muy poco se advierte en vez de celebrarse', () => {
  const rows = [0, 1].flatMap(ago => [meal(ago, 1800), complete(ago)])
  expect(averageBalance(energyDays([weight, ...rows], body, today, 7))).toBeNull()
  const three = [...rows, meal(2, 1800), complete(2)]
  expect(averageBalance(energyDays([weight, ...three], body, today, 7))).toEqual({ low: 250, high: 840, days: 3 })
  expect(tooLittle(day([meal(0, 800), complete(0)]), 'male')).toBe(true)
  expect(tooLittle(day([meal(0, 2000), complete(0)]), 'male')).toBe(false)
  expect(missingForEstimate({ ...body, age: null }, null)).toEqual(['un registro de peso', 'tu edad'])
  expect(energyDays([weight, meal(0, 1500), complete(0)], { ...body, age: 15 }, today, 1)[0].balance).toBeNull()
})
