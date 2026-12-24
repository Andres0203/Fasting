// @vitest-environment node
import { expect, it } from 'vitest'
import type { FastSession } from '../apps/fasting/src/data/schemas/fast-session'
import type { JournalEntry } from '../apps/fasting/src/data/schemas/journal'
import type { KitchenRecord } from '../apps/fasting/src/data/schemas/kitchen'
import { recipesContext } from '../apps/fasting/src/domain/ai/context'
import { appetite } from '../apps/fasting/src/domain/learning/appetite'
import { learns } from '../apps/fasting/src/domain/learning/areas'
import { digestionMemory } from '../apps/fasting/src/domain/learning/digestion'

const today = '2026-03-30'
const at = (ago: number, hour: number) => new Date(2026, 2, 30 - ago, hour).toISOString()
const base = (instant: string) => ({ id: crypto.randomUUID(), revision: 1, createdAt: instant, updatedAt: instant, at: instant, notes: null })
const meal = (ago: number, hour: number, names: string[]): JournalEntry => ({ ...base(at(ago, hour)), kind: 'meal', type: null,
  description: names.join(' con '), portion: null, kcalMin: null, kcalMax: null,
  items: names.map(name => ({ name, portion: '', kcalMin: 1, kcalMax: 2 })) })
const note = (ago: number, hour: number, bad: boolean, mealId: string | null = null): JournalEntry => ({ ...base(at(ago, hour)),
  kind: 'digestion', symptoms: [bad ? 'bloating' : 'none'], intensity: null, durationMinutes: null, bristol: null, mealId })
const verdict = (name: string, answer: 'confirmed' | 'rejected'): KitchenRecord => ({ ...base(at(0, 1)), id: crypto.randomUUID(),
  kind: 'verdict', subject: 'avoid', name, answer } as unknown as KitchenRecord)
/** One lunch a day, evaluated two hours later. */
const lunches = (from: number, count: number, names: string[], bad: (index: number) => boolean) =>
  Array.from({ length: count }, (_, index) => [meal(from + index, 13, names), note(from + index, 15, bad(index))]).flat()
const food = (result: ReturnType<typeof digestionMemory>, name: string) => result.foods.find(row => row.names.includes(name))

const history = [...lunches(1, 5, ['Cebolla', 'Carne'], () => true), ...lunches(6, 8, ['Arroz'], index => index === 0)]

it('no afirma nada sin comidas evaluadas ni sin ejemplos que sienten bien', () => {
  const unevaluated = Array.from({ length: 20 }, (_, index) => meal(index + 1, 13, ['Arroz']))
  expect(digestionMemory(unevaluated, [], today, 6)).toMatchObject({ ready: false, evaluated: 0, foods: [] })
  expect(digestionMemory(lunches(1, 12, ['Arroz'], () => true), [], today, 6)).toMatchObject({ ready: false, fine: 0, foods: [] })
})

it('compara con los días sin el alimento, dice los conteos y junta lo inseparable', () => {
  const result = digestionMemory(history, [], today, 6)
  expect(food(result, 'Cebolla')).toMatchObject({ names: ['Cebolla', 'Carne'], level: 'recurrent', days: 5, bad: 5, otherDays: 8, otherBad: 1 })
  expect(food(result, 'Arroz')).toMatchObject({ level: 'tolerated', days: 8, bad: 1 })
  // Deleting the notes removes the finding: nothing was stored.
  expect(digestionMemory(history.filter(row => row.kind !== 'digestion'), [], today, 6).foods).toEqual([])
})

it('si las molestias pasan igual sin el alimento, no lo señala', () => {
  const same = [...lunches(1, 6, ['Leche'], index => index < 3), ...lunches(7, 6, ['Arroz'], index => index < 3)]
  expect(food(digestionMemory(same, [], today, 6), 'Leche')!.level).toBe('unclear')
})

it('la ventana decide qué comidas quedan expuestas, no solo la última', () => {
  const day = [meal(1, 8, ['Huevo']), meal(1, 13, ['Arroz']), note(1, 17, true)]
  const many = [...day, ...lunches(2, 12, ['Papa'], () => false)]
  expect(digestionMemory(many, [], today, 6).evaluated).toBe(13)
  expect(digestionMemory(many, [], today, 12).evaluated).toBe(14)
})

it('solo lo que la persona decide evitar llega a las recetas como exclusión', () => {
  const onion = [verdict('Cebolla', 'confirmed'), verdict('Carne', 'rejected')]
  expect(recipesContext([], history, 'lunch', true, today).excluded).toBe('')
  const request = recipesContext(onion, history, 'lunch', true, today)
  expect(request.excluded).toBe('Cebolla')
  expect(JSON.stringify(request.memory)).not.toContain('Cebolla')
  expect(food(digestionMemory(history, [verdict('Cebolla', 'rejected'), verdict('Carne', 'rejected')], today, 6), 'Cebolla')).toBeUndefined()
})

it('hambre: compara con suficientes días y no invita a alargar el ayuno', () => {
  const mood = (ago: number, hunger: number): JournalEntry => ({ ...base(at(ago, 16)), kind: 'mood', hunger, anxiety: null,
    emotion: null, context: null, foods: null, triggers: ['stress'], strategy: null, outcome: null })
  const fast = (ago: number, hours: number): FastSession => ({ id: crypto.randomUUID(), revision: 1, createdAt: at(ago, 12),
    updatedAt: at(ago, 12), startedAt: at(ago, 12 - hours), endedAt: at(ago, 12), targetMinutes: 720 })
  const moods = Array.from({ length: 10 }, (_, index) => mood(index, index < 5 ? 5 : 2))
  const fasts = Array.from({ length: 10 }, (_, index) => fast(index, index < 5 ? 16 : 11))
  const list = appetite(moods, fasts, today)
  const get = (id: string) => list.find(row => row.id === id)!
  expect(get('fast-hunger').lines[0]).toBe('Tras ayunos de 14 h o más, hambre media 5 de 5 (5 días); tras ayunos más cortos, 2 (5 días).')
  expect(get('fast-hunger').lines.at(-1)).toContain('no hace falta alargar un ayuno')
  expect(get('triggers').lines).toEqual(['Estrés: 10 veces.'])
  expect(get('sleep-hunger').lines).toEqual([])
})

it('cada área se apaga por separado sin quitar las restricciones declaradas', () => {
  const learning = (enabled: boolean, off: ('cooking' | 'digestion')[]) => ({ ...base(at(0, 1)), kind: 'learning', enabled, off }) as unknown as KitchenRecord
  expect(learns([], 'digestion')).toBe(true)
  expect(learns([learning(true, ['cooking'])], 'cooking')).toBe(false)
  expect(learns([learning(true, ['cooking'])], 'digestion')).toBe(true)
  expect(learns([learning(false, [])], 'routines')).toBe(false)
  expect(recipesContext([learning(true, ['cooking']), verdict('Cebolla', 'confirmed')], history, 'lunch', true, today).excluded).toBe('Cebolla')
})
