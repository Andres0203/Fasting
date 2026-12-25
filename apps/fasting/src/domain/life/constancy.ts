import type { LifeOf, LifeRecord } from '../../data/schemas/life'
import { lastDays } from '../journal/summary'

/**
 * Constancy without streaks: how many days of each week had something, against a number the person
 * chooses. Rest and special days lower that number, and a missed day removes nothing.
 */
export function weekOf(day: string) {
  const value = new Date(`${day}T12:00:00Z`)
  value.setUTCDate(value.getUTCDate() - (value.getUTCDay() + 6) % 7)
  return value.toISOString().slice(0, 10)
}

const weekDays = (monday: string) => Array.from({ length: 7 }, (_, index) => {
  const value = new Date(`${monday}T12:00:00Z`)
  value.setUTCDate(value.getUTCDate() + index)
  return value.toISOString().slice(0, 10)
})

export function constancy(days: ReadonlySet<string>, life: readonly LifeRecord[], goal: number, today: string) {
  const pauses = new Map(life.filter((row): row is LifeOf<'pause'> => row.kind === 'pause').map(row => [row.date, row.reason]))
  const of = (monday: string) => {
    const week = weekDays(monday)
    const paused = week.filter(day => pauses.has(day) && !days.has(day)).length
    const target = Math.min(goal, 7 - paused)
    const done = week.filter(day => days.has(day)).length
    return { week, done, target, met: done > 0 && done >= target }
  }
  const current = of(weekOf(today))
  const weeks = [...new Set([...days].map(weekOf))]
  return {
    days: current.week.map(date => ({ date, active: days.has(date), pause: pauses.get(date) ?? null, future: date > today })),
    done: current.done,
    target: current.target,
    met: current.met,
    month: lastDays(today, 30).filter(day => days.has(day)).length,
    weeksMet: weeks.filter(week => of(week).met).length,
    today: pauses.get(today) ?? null,
  }
}

/** Saturday or Sunday of a week with something recorded and no reflection yet. */
export const reviewDue = (today: string, activeThisWeek: number, reflected: boolean) =>
  [0, 6].includes(new Date(`${today}T12:00:00Z`).getUTCDay()) && activeThisWeek >= 2 && !reflected
