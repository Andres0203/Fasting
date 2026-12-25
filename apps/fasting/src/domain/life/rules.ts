/**
 * Every number of the game in one place. Nothing here rewards weighing, fasting, eating less or
 * skipping a meal, and doing something more times than its daily limit earns nothing.
 */
export const rules = {
  meal: { xp: 10, perDay: 4, label: 'Registrar una comida' },
  plan: { xp: 15, perDay: 2, label: 'Planificar una comida' },
  hydration: { xp: 10, perDay: 1, label: 'Llegar a tu meta de líquidos' },
  activity: { xp: 20, perDay: 1, label: 'Moverte, a tu manera' },
  appetite: { xp: 10, perDay: 1, label: 'Anotar hambre o saciedad' },
  digestion: { xp: 10, perDay: 1, label: 'Anotar cómo te sientes al digerir' },
  comeback: { xp: 20, perDay: 1, label: 'Volver después de unos días' },
  reflection: { xp: 25, perDay: 1, label: 'Completar la reflexión de la semana' },
} as const
export type RuleId = keyof typeof rules

export const dailyXpLimit = 80
/** Days without any record after which coming back is welcomed, and how often it can count. */
export const comebackGap = 3
export const comebackEvery = 14
/** A personal goal above this does not have to be reached to earn the hydration experience. */
export const hydrationRewardCapMl = 3000

/** Total experience needed to reach a level: 0, 100, 250, 450, 700… */
export const levelStart = (level: number) => 25 * (level - 1) * (level + 2)

export const accessoryLevels = { none: 1, leaf: 2, scarf: 3, flower: 5, glasses: 4, hat: 7 } as const
