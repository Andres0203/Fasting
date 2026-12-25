import type { JournalEntry } from '../../data/schemas/journal'
import type { KitchenRecord } from '../../data/schemas/kitchen'
import { accessories, defaultSettings, type LifeOf, type LifeRecord, type SettingsFields } from '../../data/schemas/life'
import { lastDays, localDay } from '../journal/summary'
import { achievements } from './achievements'
import { constancy, weekOf } from './constancy'
import { gardenOf, gardenReached } from './garden'
import { quietDays } from './insights'
import {
  accessoryLevels, comebackEvery, comebackGap, dailyXpLimit, hydrationRewardCapMl, levelStart, rules, type RuleId,
} from './rules'

export type LifeInput = {
  entries: readonly JournalEntry[]
  kitchen: readonly KitchenRecord[]
  life: readonly LifeRecord[]
  /** null when the person turned the goal off. */
  hydrationGoalMl: number | null
  today: string
}

/** One thing that earned experience. The id is stable, so it can never count twice. */
export type LifeEvent = { id: string; rule: RuleId; day: string; xp: number }

export const settingsOf = (life: readonly LifeRecord[]): SettingsFields =>
  life.find((row): row is LifeOf<'settings'> => row.kind === 'settings') ?? defaultSettings

const dayNumber = (day: string) => Math.round(Date.parse(day) / 86_400_000)

/** Records that count: created after a restart, if there was one, and never dated in the future. */
function counted(input: LifeInput) {
  const { since } = settingsOf(input.life)
  const after = (row: { createdAt: string }) => since === null || row.createdAt > since
  const entries = input.entries.filter(row => after(row) && localDay(row.at) <= input.today)
  const kitchen = input.kitchen.filter(after)
  return { entries, kitchen }
}

/** Days on which the person did something with the app. Weighing and fasting are left out on purpose. */
export function activeDays(entries: readonly JournalEntry[], kitchen: readonly KitchenRecord[]) {
  return new Set([
    ...entries.filter(row => row.kind !== 'weight' && row.kind !== 'measure').map(row => localDay(row.at)),
    ...kitchen.filter(row => row.kind === 'plan' || row.kind === 'cooked').map(row => localDay(row.createdAt)),
  ])
}

/** The days on which somebody came back after at least `comebackGap` empty days. */
export function comebacks(days: ReadonlySet<string>) {
  const sorted = [...days].sort()
  return sorted.filter((day, index) => index > 0 && dayNumber(day) - dayNumber(sorted[index - 1]) > comebackGap)
}

export function lifeEvents(input: LifeInput): LifeEvent[] {
  const { entries, kitchen } = counted(input)
  const found: { rule: RuleId; key: string; day: string }[] = []
  const add = (rule: RuleId, key: string, day: string) => { found.push({ rule, key, day }) }

  for (const row of entries) {
    const day = localDay(row.at)
    if (row.kind === 'meal') add('meal', row.id, day)
    else if (row.kind === 'activity') add('activity', day, day)
    else if (row.kind === 'mood') add('appetite', day, day)
    else if (row.kind === 'digestion') add('digestion', day, day)
  }
  for (const row of kitchen) if (row.kind === 'plan') add('plan', row.id, localDay(row.createdAt))

  if (input.hydrationGoalMl !== null) {
    const goal = Math.min(input.hydrationGoalMl, hydrationRewardCapMl)
    const drunk = new Map<string, number>()
    for (const row of entries) {
      if (row.kind === 'beverage') drunk.set(localDay(row.at), (drunk.get(localDay(row.at)) ?? 0) + row.volumeMl)
    }
    for (const [day, ml] of drunk) if (ml >= goal) add('hydration', day, day)
  }

  let last = -Infinity
  for (const day of comebacks(activeDays(entries, kitchen))) {
    if (dayNumber(day) - last < comebackEvery) continue
    add('comeback', day, day)
    last = dayNumber(day)
  }
  for (const row of input.life) {
    if (row.kind !== 'reflection' || !(row.wentWell.trim() || row.next.trim())) continue
    const { since } = settingsOf(input.life)
    if (since === null || row.createdAt > since) add('reflection', row.week, localDay(row.createdAt))
  }

  // One event per id, then the limit of each rule and of the whole day.
  const unique = new Map(found.map(row => [`${row.rule}:${row.key}`, row]))
  const perRule = new Map<string, number>()
  const perDay = new Map<string, number>()
  const events: LifeEvent[] = []
  for (const [id, { rule, day }] of [...unique].sort(([a], [b]) => a.localeCompare(b))) {
    const times = perRule.get(`${rule} ${day}`) ?? 0
    if (times >= rules[rule].perDay) continue
    perRule.set(`${rule} ${day}`, times + 1)
    const earned = perDay.get(day) ?? 0
    const xp = Math.min(rules[rule].xp, dailyXpLimit - earned)
    perDay.set(day, earned + xp)
    if (xp > 0) events.push({ id, rule, day, xp })
  }
  return events
}

export function levelFor(xp: number) {
  let level = 1
  while (xp >= levelStart(level + 1)) level++
  return { level, into: xp - levelStart(level), span: levelStart(level + 1) - levelStart(level) }
}

/** Everything the companion and the life screen show. */
export function lifeState(input: LifeInput) {
  const settings = settingsOf(input.life)
  const { entries, kitchen } = counted(input)
  const events = lifeEvents(input)
  const xp = events.reduce((sum, row) => sum + row.xp, 0)
  const level = levelFor(xp)
  const days = activeDays(entries, kitchen)
  const progress = constancy(days, input.life, settings.weeklyGoal, input.today)

  const stored = new Set(input.life.flatMap(row => row.kind === 'unlock' ? [row.key] : []))
  const stats = {
    meals: entries.filter(row => row.kind === 'meal').length,
    plans: kitchen.filter(row => row.kind === 'plan').length,
    hydrationDays: events.filter(row => row.rule === 'hydration').length,
    activityDays: events.filter(row => row.rule === 'activity').length,
    comebacks: events.filter(row => row.rule === 'comeback').length,
    reflections: events.filter(row => row.rule === 'reflection').length,
    weeksMet: progress.weeksMet,
    activeDays: days.size,
  }
  const earnedAchievements = achievements.filter(row => stats[row.stat] >= row.need).map(row => row.id)
  const reached = [
    ...earnedAchievements,
    ...gardenReached(level.level, new Set([...stored, ...earnedAchievements])),
    ...accessories.filter(key => key !== 'none' && level.level >= accessoryLevels[key]).map(key => `accessory:${key}`),
  ]
  // What was unlocked once stays unlocked, whatever is edited or deleted later.
  const unlocked = new Set([...stored, ...reached])
  const recent = new Set(lastDays(input.today, 7))

  return {
    settings, xp, ...level, events, stats, unlocked,
    garden: gardenOf(unlocked),
    pending: reached.filter(key => !stored.has(key)),
    constancy: progress,
    todayXp: events.filter(row => row.day === input.today).reduce((sum, row) => sum + row.xp, 0),
    habits: {
      meals: events.filter(row => row.rule === 'meal' && recent.has(row.day)).length,
      hydration: events.filter(row => row.rule === 'hydration' && recent.has(row.day)).length,
      activity: events.filter(row => row.rule === 'activity' && recent.has(row.day)).length,
    },
    week: {
      meals: entries.filter(row => row.kind === 'meal' && weekOf(localDay(row.at)) === weekOf(input.today)).length,
      activity: events.filter(row => row.rule === 'activity' && weekOf(row.day) === weekOf(input.today)).length,
      hydration: events.filter(row => row.rule === 'hydration' && weekOf(row.day) === weekOf(input.today)).length,
      plans: kitchen.filter(row => row.kind === 'plan' && weekOf(localDay(row.createdAt)) === weekOf(input.today)).length,
    },
    quieted: new Set(input.life.flatMap(row => row.kind === 'quiet'
      && dayNumber(input.today) - dayNumber(row.date) < quietDays ? [row.topic] : [])),
    reflection: input.life.find((row): row is LifeOf<'reflection'> => row.kind === 'reflection' && row.week === weekOf(input.today)),
  }
}

export type LifeState = ReturnType<typeof lifeState>
