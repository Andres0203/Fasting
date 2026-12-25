import { expect, it } from 'vitest'
import { mealItemSchema } from '../apps/fasting/src/data/schemas/meal-analysis'
import { nextCount, portionCount, withCount } from '../apps/fasting/src/domain/journal/portions'

it('cambia la cantidad de un ingrediente con sus calorías y sin cambiar el formato', () => {
  const egg = { name: 'Huevo', portion: '1 unidad', kcalMin: 65, kcalMax: 80 }
  const three = withCount(egg, 3)
  expect(three).toEqual({ name: 'Huevo', portion: '3 × 1 unidad', kcalMin: 195, kcalMax: 240 })
  expect(portionCount(three)).toBe(3)
  expect(mealItemSchema.safeParse(three).success).toBe(true)
  expect(withCount(three, 1)).toEqual(egg)
  expect(withCount(egg, nextCount(1, -1))).toEqual({ name: 'Huevo', portion: '½ × 1 unidad', kcalMin: 33, kcalMax: 40 })
  expect(nextCount(.5, 1)).toBe(1)
  expect(nextCount(.5, -1)).toBe(.5)
  expect(nextCount(20, 1)).toBe(20)
  expect(withCount({ ...egg, portion: '' }, 2).portion).toBe('2 × porción')
})
