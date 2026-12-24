import type { KitchenOf, KitchenRecord, LearningArea } from '../../data/schemas/kitchen'

export function learningState(records: readonly KitchenRecord[]) {
  const row = records.find((record): record is KitchenOf<'learning'> => record.kind === 'learning')
  return { enabled: row?.enabled ?? true, off: row?.off ?? [] }
}

/** Whether observations of one area are worked out and used. Declared restrictions never depend on it. */
export function learns(records: readonly KitchenRecord[], area: LearningArea) {
  const { enabled, off } = learningState(records)
  return enabled && !off.includes(area)
}
