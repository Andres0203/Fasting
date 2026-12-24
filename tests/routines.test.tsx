// @vitest-environment node
import { expect, it } from 'vitest'
import type { FastSession } from '../apps/fasting/src/data/schemas/fast-session'
import type { JournalEntry } from '../apps/fasting/src/data/schemas/journal'
import { missing, routines, type RoutineId } from '../apps/fasting/src/domain/learning/routines'

const today = '2026-03-30'
/** A local instant `ago` days before today. */
const at = (ago: number, time: string) => {
  const [hour, minute] = time.split(':').map(Number)
  return new Date(2026, 2, 30 - ago, hour, minute).toISOString()
}
const base = (instant: string) => ({ id: crypto.randomUUID(), revision: 1, createdAt: instant, updatedAt: instant, at: instant, notes: null })
const meal = (ago: number, time: string, type: 'breakfast' | 'lunch' | 'dinner' | null = null): JournalEntry =>
  ({ ...base(at(ago, time)), kind: 'meal', type, description: 'Plato', portion: null, kcalMin: null, kcalMax: null, items: [] })
const drink = (ago: number, volumeMl: number): JournalEntry => ({ ...base(at(ago, '10:00')), kind: 'beverage', type: 'water', volumeMl })
const night = (ago: number, hours: number): JournalEntry =>
  ({ ...base(at(ago, '07:00')), kind: 'sleep', bedAt: new Date(Date.parse(at(ago, '07:00')) - hours * 3_600_000).toISOString(), quality: 3 })
const fast = (ago: number): FastSession => ({ id: crypto.randomUUID(), revision: 1, createdAt: at(ago, '12:00'), updatedAt: at(ago, '12:00'),
  startedAt: at(ago + 1, '20:00'), endedAt: at(ago, '12:00'), targetMinutes: 960 })
const get = (list: ReturnType<typeof routines>, id: RoutineId) => list.find(row => row.id === id)!
const days = (count: number, make: (ago: number) => JournalEntry[]) => Array.from({ length: count }, (_, index) => make(index + 1)).flat()

it('sin datos suficientes no afirma nada y dice cuánto falta', () => {
  const list = routines(days(3, ago => [meal(ago, '13:00')]), [], today)
  expect(list.every(row => row.lines.length === 0)).toBe(true)
  expect(missing(get(list, 'times'))).toEqual(['3 de 7 días con comidas'])
  expect(missing(get(list, 'fasts'))).toEqual(['0 de 5 ayunos terminados'])
  // Today is not over, and what is older than six weeks no longer counts.
  const outside = [meal(0, '08:00'), ...Array.from({ length: 10 }, (_, index) => meal(60 + index, '13:00'))]
  expect(missing(get(routines(outside, [], today), 'times'))).toEqual(['0 de 7 días con comidas'])
})

it('horarios, ventana, noche, momentos, bebidas y ayunos con datos suficientes', () => {
  const entries = days(14, ago => [meal(ago, '12:00', 'lunch'), meal(ago, '19:00', 'dinner'), drink(ago, 1500),
    ...(ago <= 2 ? [meal(ago - 1, '01:00')] : [])])
  const list = routines(entries, Array.from({ length: 6 }, (_, index) => fast(index + 1)), today)
  expect(get(list, 'times').lines[0]).toBe('Primera comida hacia las 12:00 (14 de 14 días a menos de una hora).')
  expect(get(list, 'spread').lines[0]).toBe('Sueles registrar 2 comidas al día.')
  expect(get(list, 'window').lines[0]).toContain('7 h 00 min')
  // The 01:00 meals belong to the evening before.
  expect(get(list, 'night').lines[0]).toBe('Comiste algo entre las 22:00 y las 5:00 en 2 de 14 días.')
  expect(get(list, 'moments').lines).toContain('Desayuno: 0 de 14 días.')
  expect(get(list, 'drinks').lines[0]).toBe('En un día con registro sueles anotar 1500 ml.')
  expect(get(list, 'fasts').lines).toEqual(['Suelen empezar hacia las 20:00.', 'Duración habitual: 16 h 00 min.'])
})

it('los cambios de hábito se ven y lo borrado deja de contar', () => {
  const entries = days(28, ago => [meal(ago, ago <= 14 ? '21:00' : '19:00'), drink(ago, ago <= 14 ? 1800 : 1200)])
  expect(get(routines(entries, [], today), 'trend').lines).toEqual([
    'La última comida ahora es 2 h 00 min más tarde que antes.', 'Anotas 600 ml más de bebida al día.',
  ])
  expect(get(routines(entries.slice(0, 20), [], today), 'trend').lines).toEqual([])
})

it('compara entre semana con fin de semana', () => {
  const entries = days(14, ago => {
    const weekend = [0, 6].includes(new Date(2026, 2, 30 - ago).getDay())
    return [meal(ago, weekend ? '10:00' : '07:00'), meal(ago, '19:00')]
  })
  expect(get(routines(entries, [], today), 'week').lines).toEqual([
    'Primera comida: entre semana hacia las 07:00, fin de semana hacia las 10:00 (3 h 00 min más tarde).',
    'Última comida: entre semana hacia las 19:00, fin de semana hacia las 19:00 (parecido).',
  ])
})

it('cena y sueño se presentan como coincidencia', () => {
  const entries = days(12, ago => [meal(ago, ago % 2 ? '19:00' : '22:00'), night(ago - 1, ago % 2 ? 8 : 6)])
  expect(get(routines(entries, [], today), 'sleep').lines).toEqual([
    'Cenando antes de las 21:00 sueles dormir 8 h 00 min; más tarde, 6 h 00 min.',
    'Es una coincidencia en tus registros, no una causa.',
  ])
})
