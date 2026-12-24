import type { RestoreCount } from '../../data/schemas/backup'

type Row = { id: string; revision: number; createdAt: string; updatedAt: string }

export const emptyCount = (): RestoreCount => ({ added: 0, replaced: 0, kept: 0, same: 0, rejected: 0 })

const sorted = (value: object) => JSON.stringify(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)))
export const sameContent = (a: object, b: object) => sorted(a) === sorted(b)
const content = ({ revision, createdAt, updatedAt, ...rest }: Row) => rest

/**
 * What to store for one record of a copy. Nothing is ever deleted, and a different local version
 * wins unless replacing was chosen. A replacement gets a new revision so open screens notice.
 */
export function merge<T extends Row>(local: T | undefined, incoming: T, replace: boolean):
  { result: 'added' | 'replaced'; row: T } | { result: 'same' | 'kept' } {
  if (local === undefined) return { result: 'added', row: incoming }
  if (sameContent(content(local), content(incoming))) return { result: 'same' }
  if (!replace) return { result: 'kept' }
  return { result: 'replaced', row: { ...incoming, revision: Math.max(local.revision, incoming.revision) + 1 } }
}
