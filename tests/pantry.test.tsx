// @vitest-environment node
import { expect, it } from 'vitest'
import { products } from '../apps/fasting/src/domain/kitchen/phrases'

it('separa lo dictado en productos con su cantidad', () => {
  expect(products('dos huevos, leche y un kilo de arroz')).toEqual([
    { name: 'Huevos', quantity: 'dos' }, { name: 'Leche', quantity: '' }, { name: 'Arroz', quantity: 'un kilo' },
  ])
  expect(products('1,5 litros de leche coma tomate\nqueso.')).toEqual([
    { name: 'Leche', quantity: '1,5 litros' }, { name: 'Tomate', quantity: '' }, { name: 'Queso', quantity: '' },
  ])
  expect(products('un kilo y medio de papa')).toEqual([{ name: 'Papa', quantity: 'un kilo y medio' }])
  expect(products(' , ; ')).toEqual([])
})
