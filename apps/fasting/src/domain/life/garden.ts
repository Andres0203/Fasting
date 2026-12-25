import type { Scene } from '../../data/schemas/life'
import { achievements } from './achievements'

/**
 * The garden grows with what was accumulated, never with weight or with eating less. What appears
 * stays: nothing withers, nothing is bought and nothing is left to chance.
 */
type Need = { level: number } | { achievement: typeof achievements[number]['id'] }

export const stages = ['Semilla', 'Crecimiento', 'Equilibrio', 'Bienestar'] as const
export const stageLevels = [1, 3, 5, 8] as const

export const gardenItems = [
  { id: 'flowers', title: 'Flores', need: { level: 2 } },
  { id: 'bush', title: 'Arbusto', need: { achievement: 'first-plan' } },
  { id: 'tree', title: 'Árbol', need: { level: 3 } },
  { id: 'stones', title: 'Sendero de piedras', need: { achievement: 'move-5' } },
  { id: 'pond', title: 'Estanque', need: { achievement: 'water-5' } },
  { id: 'lantern', title: 'Farol', need: { achievement: 'comeback' } },
  { id: 'bird', title: 'Pajarito', need: { achievement: 'reflect' } },
  { id: 'fireflies', title: 'Luciérnagas', need: { achievement: 'weeks-4' } },
  { id: 'blossom', title: 'Árbol en flor', need: { level: 8 } },
] as const satisfies readonly { id: string; title: string; need: Need }[]
export type GardenItem = typeof gardenItems[number]['id']

export const sceneLevels: Record<Scene, number> = { day: 1, sunset: 4, night: 6 }

export const needLabel = (need: Need) => 'level' in need ? `al llegar al nivel ${need.level}`
  : `con el logro «${achievements.find(row => row.id === need.achievement)!.title}»`

/** Keys to keep forever once reached. */
export function gardenReached(level: number, reached: ReadonlySet<string>) {
  return [
    ...gardenItems.filter(({ need }) => 'level' in need ? level >= need.level : reached.has(need.achievement))
      .map(row => `garden:${row.id}`),
    ...stageLevels.flatMap((needed, index) => index > 0 && level >= needed ? [`stage:${index}`] : []),
    ...(Object.keys(sceneLevels) as Scene[]).filter(key => key !== 'day' && level >= sceneLevels[key]).map(key => `scene:${key}`),
  ]
}

export function gardenOf(unlocked: ReadonlySet<string>) {
  const stage = Math.max(0, ...stages.map((_, index) => unlocked.has(`stage:${index}`) ? index : 0))
  return {
    stage,
    items: gardenItems.filter(row => unlocked.has(`garden:${row.id}`)).map(row => row.id),
    next: gardenItems.find(row => !unlocked.has(`garden:${row.id}`)),
  }
}
