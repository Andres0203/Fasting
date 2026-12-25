// @vitest-environment node
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { kitchenRecordSchema, type KitchenInput } from '../apps/fasting/src/data/schemas/kitchen'
import { recipesRequestSchema } from '../apps/fasting/src/data/schemas/recipes'
import type { JournalEntry } from '../apps/fasting/src/data/schemas/journal'
import { recipesContext } from '../apps/fasting/src/domain/ai/context'
import { createBackup, readBackup, restoreBackup } from '../apps/fasting/src/domain/backup/backup'
import { knownMeals } from '../apps/fasting/src/domain/journal/known-meals'
import { openKitchenPreview } from '../apps/fasting/src/domain/kitchen/preview'
import { culinaryMemory } from '../apps/fasting/src/domain/learning/culinary'

const today = '2026-03-31'
const day = (ago: number) => new Date(Date.parse(`${today}T12:00:00Z`) - ago * 86_400_000).toISOString()

beforeEach(() => { vi.stubGlobal('indexedDB', new IDBFactory()); vi.stubGlobal('IDBKeyRange', IDBKeyRange) })
afterEach(() => vi.unstubAllGlobals())

const item = (name: string) => ({ name, portion: '1 porción', kcalMin: 50, kcalMax: 80 })
function meal(ago: number, description: string, ingredients: string[], type: 'lunch' | 'dinner' = 'lunch', kcal = 300): JournalEntry {
  const at = day(ago)
  return { id: crypto.randomUUID(), revision: 1, createdAt: at, updatedAt: at, at, notes: null, kind: 'meal', type,
    description, portion: null, kcalMin: kcal, kcalMax: kcal, items: ingredients.map(item) }
}
const cooked = (title: string, ingredients: string[], rating: 'liked' | 'disliked' | 'changes' | null, ago = 1, changes = ''): KitchenInput =>
  ({ kind: 'cooked', title, date: day(ago).slice(0, 10), ingredients, rating, satiety: null, minutes: 30, changes })
const tastes = (values: Partial<Record<'likes' | 'dislikes' | 'allergies' | 'excluded', string>> = {}): KitchenInput =>
  ({ kind: 'tastes', diet: null, likes: '', dislikes: '', allergies: '', excluded: '', ...values })

async function kitchen(...inputs: KitchenInput[]) {
  const store = await openKitchenPreview(() => Date.parse(`${today}T12:00:00Z`))
  await store.add(inputs)
  return store
}
const lunches = [1, 2, 3].map(ago => meal(ago, 'Arroz con pollo', ['Arroz', 'Pollo', 'Sal']))

it('observa lo que se repite en días distintos, sin llamarlo favorito, y lo olvida al borrar o envejecer', async () => {
  const store = await kitchen()
  const records = await store.read()
  const sameDay = [meal(1, 'Sopa', ['Papa']), meal(1, 'Sopa', ['Papa'], 'dinner'), meal(1, 'Sopa', ['Papa'])]
  expect(culinaryMemory(sameDay, records, today).ingredients).toEqual([])
  const memory = culinaryMemory(lunches, records, today)
  expect(memory.ingredients.map(row => [row.name, row.days])).toEqual([['Arroz', 3], ['Pollo', 3]])
  expect(memory.dishes).toEqual([{ name: 'Arroz con pollo', meal: 'lunch', days: 3 }])
  expect([memory.likes, memory.hypotheses]).toEqual([[], []])
  expect(culinaryMemory(lunches.slice(1), records, today).ingredients).toEqual([])
  expect(culinaryMemory(lunches, records, '2026-08-01').ingredients).toEqual([])
  store.close()
})

it('una suposición no es un hecho: solo se envía como gusto lo que la persona confirma', async () => {
  const store = await kitchen(cooked('Wok', ['Brócoli'], 'liked', 3), cooked('Pasta', ['Brócoli'], 'liked', 2),
    cooked('Plato generado y nunca valorado', ['Atún'], null))
  let memory = culinaryMemory([], await store.read(), today)
  expect(memory.hypotheses).toEqual([{ subject: 'like', name: 'Brócoli', dishes: ['Pasta', 'Wok'] }])
  expect(memory.likes).toEqual([])
  expect(recipesContext(await store.read(), [], 'lunch', true, today).memory!.likes).toEqual([])
  await store.answer('like', 'Brócoli', 'confirmed')
  memory = culinaryMemory([], await store.read(), today)
  expect([memory.likes, memory.hypotheses]).toEqual([['Brócoli'], []])
  await store.answer('like', 'brócoli', 'rejected')
  memory = culinaryMemory([], await store.read(), today)
  expect([memory.likes, memory.hypotheses]).toEqual([[], []])
  expect((await store.read()).filter(row => row.kind === 'verdict')).toHaveLength(1)
  store.close()
})

it('la última valoración manda y lo contradictorio no genera suposiciones', async () => {
  const store = await kitchen(cooked('Wok', ['Tofu'], 'liked', 30), cooked('Wok', ['Tofu'], 'disliked', 1),
    cooked('Curry', ['Tofu'], 'liked', 2), cooked('Sopa', ['Tofu'], 'liked', 3))
  const memory = culinaryMemory([], await store.read(), today)
  expect(memory.hypotheses).toEqual([])
  expect(memory.avoid).toEqual(['Wok'])
  expect(memory.cooked.map(dish => [dish.title, dish.rating])).toContainEqual(['Wok', 'disliked'])
  expect(memory.cookingMinutes).toBe(30)
  store.close()
})

it('las alergias, exclusiones y disgustos declarados prevalecen sobre todo lo aprendido', async () => {
  const store = await kitchen(cooked('Salsa de maní', ['Maní'], 'liked', 3), cooked('Ensalada', ['Maní', 'Apio'], 'liked', 2))
  await store.answer('like', 'Maní', 'confirmed')
  await store.saveTastes(tastes({ allergies: 'maní', dislikes: 'arroz' }) as never)
  const request = recipesContext(await store.read(), lunches, 'lunch', true, today)
  // Only the allergy field itself may name it.
  expect(JSON.stringify(request.memory)).not.toMatch(/maní|arroz"/i)
  expect(request.memory!.frequent).toEqual(['Pollo'])
  expect(request.allergies).toBe('maní')
  store.close()
})

it('la recomendación cambia con el conocimiento, cumple el contrato y se puede apagar', async () => {
  const store = await kitchen(tastes())
  const ask = async (meals: JournalEntry[] = []) => recipesContext(await store.read(), meals, 'lunch', true, today)
  expect((await ask()).memory).toBeUndefined()
  await store.add([cooked('Wok', ['Tofu'], 'changes', 1, 'menos salsa')])
  await store.answer('recipe', 'Lasaña', 'rejected')
  const request = await ask(lunches)
  expect(recipesRequestSchema.safeParse(request).success).toBe(true)
  expect(request.memory).toMatchObject({ liked: [{ title: 'Wok', changes: 'menos salsa' }], avoid: ['Lasaña'],
    usualDishes: ['Arroz con pollo'], frequent: ['Arroz', 'Pollo'] })
  expect((await recipesContext(await store.read(), lunches, 'dinner', true, today)).memory!.usualDishes).toEqual([])
  expect(JSON.stringify(request)).not.toMatch(/kcal|weight|sleep/)
  await store.setLearning(false)
  expect((await ask(lunches)).memory).toBeUndefined()
  expect((await store.read()).some(row => row.kind === 'cooked')).toBe(true)
  store.close()
})

it('la memoria viaja en la copia y se reconstruye en un teléfono vacío', async () => {
  const store = await kitchen(cooked('Wok', ['Tofu'], 'liked', 2), cooked('Curry', ['Tofu'], 'liked', 1))
  await store.answer('like', 'Tofu', 'confirmed')
  const before = culinaryMemory([], await store.read(), today)
  store.close()
  const copy = await readBackup(await createBackup(''), '')
  vi.stubGlobal('indexedDB', new IDBFactory())
  await restoreBackup(copy, false, true)
  const restored = await openKitchenPreview()
  expect(culinaryMemory([], await restored.read(), today)).toEqual(before)
  restored.close()
  // Records kept before this version still read.
  expect(kitchenRecordSchema.safeParse(copy.kitchen![0]).success).toBe(true)
}, 30_000)

it('una corrección del usuario es la que se reutiliza para la misma comida', () => {
  const corrected = meal(1, 'Arepa', ['Maíz'], 'lunch', 180)
  expect(knownMeals([meal(5, 'Arepa', ['Maíz'], 'lunch', 400), corrected])[0].meal.kcalMin).toBe(180)
})

it('calcula meses de historial sin demora apreciable', async () => {
  const many = Array.from({ length: 3000 }, (_, index) => meal(index % 180, `Plato ${index % 40}`, ['Arroz', `Ingrediente ${index % 60}`, 'Pollo']))
  const start = performance.now()
  culinaryMemory(many, [], today)
  expect(performance.now() - start).toBeLessThan(1000)
})

it('avisa al pedir recetas que una dejó con hambre, sin campos nuevos', async () => {
  const store = await kitchen({ ...cooked('Ensalada', ['Lechuga'], 'liked', 2, 'con limón'), satiety: 'hungry' } as KitchenInput)
  const request = recipesContext(await store.read(), [], 'lunch', false, today)
  expect(request.memory?.liked).toEqual([{ title: 'Ensalada', changes: 'Me dejó con hambre. con limón' }])
  expect(recipesRequestSchema.safeParse(request).success).toBe(true)
  store.close()
})

it('tras meses de uso la petición sigue acotada y lleva lo último que se respondió', async () => {
  let clock = Date.parse(`${today}T12:00:00Z`) - 200 * 86_400_000
  const store = await openKitchenPreview(() => clock)
  // Seven invented months: one rated recipe and one dismissed proposal every few days.
  for (let index = 0; index < 60; index++) {
    clock += 3 * 86_400_000
    await store.add([cooked(`Receta ${index}`, [`Ingrediente ${index % 12}`], index % 3 ? 'liked' : 'disliked', (59 - index) * 3)])
    await store.answer('recipe', `Descartada ${index}`, 'rejected')
  }
  const months = Array.from({ length: 210 }, (_, ago) => meal(ago, `Plato ${ago % 9}`, ['Arroz', `Verdura ${ago % 20}`]))
  const records = await store.read()
  const request = recipesContext(records, months, 'lunch', true, today)
  expect(recipesRequestSchema.safeParse(request).success).toBe(true)
  expect(JSON.stringify(request).length).toBeLessThan(6000)
  expect(culinaryMemory(months, records, today).avoid).toContain('Descartada 59')
  // Deleting the records leaves nothing learned behind.
  expect(recipesContext([], [], 'lunch', true, today).memory).toBeUndefined()
  store.close()
})
