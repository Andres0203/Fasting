import { GlassCard } from '../../../../packages/shared-ui/components'
import type { KitchenOf } from '../data/schemas/kitchen'
import type { Journal } from '../journal/useJournal'
import { effectiveTastes } from '../domain/learning/restrictions'
import { Learned } from './Learned'
import { Pantry, Shopping } from './Lists'
import { Plan } from './Plan'
import { RecipesPanel } from './RecipesPanel'
import { Tastes } from './Tastes'
import { useKitchen } from './useKitchen'

export const kitchenTabs = { plan: 'Plan', recipes: 'Recetas', shopping: 'Compras', pantry: 'Despensa', tastes: 'Gustos' } as const
export type KitchenTab = keyof typeof kitchenTabs
const titles: Record<KitchenTab, string> = {
  plan: 'Plan de la semana', recipes: 'Recetas', shopping: 'Lista de compras', pantry: 'En casa', tastes: 'Gustos y alergias',
}

export function KitchenPanel({ tab, journal, today }: { tab: KitchenTab; journal: Journal; today: string }) {
  const kitchen = useKitchen()
  const tastes = (kitchen.records?.find(row => row.kind === 'tastes') as KitchenOf<'tastes'> | undefined) ?? null
  return (
    <GlassCard className="space-y-4" aria-labelledby="kitchen-heading">
      <h2 id="kitchen-heading">{titles[tab]}</h2>
      {kitchen.error && <p role="alert">{kitchen.error}</p>}
      {!kitchen.records || !journal.data ? !kitchen.error && <p>Abriendo tu cocina…</p>
        : tab === 'plan' ? <Plan kitchen={kitchen} journal={journal} tastes={tastes} today={today} />
          : tab === 'recipes' ? <RecipesPanel kitchen={kitchen} entries={journal.data.entries} tastes={effectiveTastes(kitchen.records)} today={today} />
          : tab === 'shopping' ? <Shopping kitchen={kitchen} />
            : tab === 'pantry' ? <Pantry kitchen={kitchen} />
              : (
                <>
                  <Tastes kitchen={kitchen} saved={tastes} />
                  <Learned kitchen={kitchen} entries={journal.data.entries} today={today} />
                </>
              )}
    </GlassCard>
  )
}
