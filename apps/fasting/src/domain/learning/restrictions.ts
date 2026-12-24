import type { KitchenOf, KitchenRecord } from '../../data/schemas/kitchen'

/** Foods the person chose to leave out of recipes after seeing an observation. */
export const avoided = (records: readonly KitchenRecord[]) => records.flatMap(row =>
  row.kind === 'verdict' && row.subject === 'avoid' && row.answer === 'confirmed' ? [row.name] : [])

/** Tastes as they apply: what was declared plus what was chosen to avoid. */
export function effectiveTastes(records: readonly KitchenRecord[]): KitchenOf<'tastes'> | null {
  const tastes = records.find((row): row is KitchenOf<'tastes'> => row.kind === 'tastes') ?? null
  const extra = avoided(records)
  if (!extra.length) return tastes
  const excluded = [tastes?.excluded, ...extra].filter(Boolean).join(', ').slice(0, 1000)
  return tastes ? { ...tastes, excluded } : {
    id: '', revision: 1, createdAt: '', updatedAt: '', kind: 'tastes', diet: null, likes: '', dislikes: '', allergies: '', excluded,
  }
}
