// @vitest-environment node
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createBackup, readBackup, restoreBackup } from '../apps/fasting/src/domain/backup/backup'
import { flagged, missingIngredients, nextMeal, planFor } from '../apps/fasting/src/domain/kitchen/plan'
import { openKitchenPreview } from '../apps/fasting/src/domain/kitchen/preview'

/** A fresh device. */
const reset = () => vi.stubGlobal('indexedDB', new IDBFactory())
beforeEach(() => { reset(); vi.stubGlobal('IDBKeyRange', IDBKeyRange) })
afterEach(() => vi.unstubAllGlobals())

const plan = (meal: 'breakfast' | 'lunch' | 'dinner', description: string) =>
  ({ kind: 'plan', date: '2030-01-10', meal, description, portion: '', eaten: false }) as const

it('guarda cocina, mueve lo comprado a la despensa y protege revisiones', async () => {
  const store = await openKitchenPreview()
  await store.add([plan('dinner', 'Sopa'), plan('breakfast', 'Arepa'),
    { kind: 'shopping', name: 'Huevos', quantity: '12', done: true },
    { kind: 'shopping', name: 'Leche', quantity: '', done: false }])
  let records = await store.read()
  expect(planFor(records, '2030-01-10').map(row => row.description)).toEqual(['Arepa', 'Sopa'])
  expect(nextMeal(records, '2030-01-10')?.description).toBe('Arepa')
  await store.store()
  records = await store.read()
  expect(records.filter(row => row.kind === 'pantry').map(row => row.name)).toEqual(['Huevos'])
  expect(records.filter(row => row.kind === 'shopping').map(row => row.name)).toEqual(['Leche'])
  const milk = records.find(row => row.kind === 'shopping')!
  await store.save({ kind: 'shopping', name: 'Leche', quantity: '', done: true }, milk)
  await expect(store.remove(milk)).rejects.toMatchObject({ code: 'CONFLICT' })
  await expect(store.save({ kind: 'pantry', name: '  ', quantity: '', place: 'pantry' })).rejects.toThrow()
  await store.saveTastes({ kind: 'tastes', diet: null, likes: '', dislikes: '', allergies: 'maní, mariscos', excluded: 'cerdo' })
  await store.saveTastes({ kind: 'tastes', diet: 'omnivore', likes: '', dislikes: '', allergies: 'maní, mariscos', excluded: 'cerdo' })
  expect((await store.read()).filter(row => row.kind === 'tastes')).toHaveLength(1)
  store.close()
})

it('avisa por palabras marcadas y arma la lista solo con lo que falta', () => {
  const tastes = { allergies: 'maní, mariscos', excluded: 'cerdo' } as never
  expect(flagged('Salsa de MANI con marisco', tastes)).toEqual(['maní', 'mariscos'])
  expect(flagged('Arroz con pollo', tastes)).toEqual([])
  const entries = [{ kind: 'meal', id: 'a', at: '2030-01-01T12:00:00.000Z', description: 'Arepa con queso', portion: null,
    kcalMin: 1, items: [{ name: 'Masa de maíz' }, { name: 'Queso' }] }] as never
  const records = [{ kind: 'pantry', name: 'queso' }] as never
  const plans = [plan('breakfast', 'arepa con queso'), plan('lunch', 'Ajiaco')] as never
  expect(missingIngredients(plans, records, entries)).toEqual({ names: ['Masa de maíz'], without: 1 })
})

it('la copia incluye la cocina y la restaura sin duplicar', async () => {
  let store = await openKitchenPreview()
  await store.add([plan('lunch', 'Ajiaco')])
  store.close()
  const file = await createBackup('')
  reset()
  const backup = await readBackup(file, '')
  expect((await restoreBackup(backup, false, true)).kitchen).toMatchObject({ added: 1 })
  expect((await restoreBackup(backup, false, true)).kitchen).toMatchObject({ same: 1 })
  store = await openKitchenPreview()
  expect(await store.read()).toHaveLength(1)
  store.close()
}, 30_000)
