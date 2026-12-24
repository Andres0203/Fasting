import type { FastSession } from '../../data/schemas/fast-session'
import type { JournalEntry } from '../../data/schemas/journal'
import type { PatternsRequest } from '../../data/schemas/patterns'
import { toLocalInput } from '../fasting/timer'
import { localDay, periodSummary } from './summary'

const time = (instant: string) => toLocalInput(instant).slice(11, 16)
const hours = (minutes: number | null) => minutes === null ? null : Math.round(minutes / 6) / 10

/** The last 30 days with records, reduced to what is sent for analysis. Oldest first. */
export function patternDays(entries: readonly JournalEntry[], fasts: readonly FastSession[], today: string): PatternsRequest['days'] {
  return periodSummary(entries, fasts, today, 30).days.reverse().map(day => {
    const night = day.nights[0]
    return {
      date: day.date,
      fastHours: hours(day.fastMinutes),
      meals: entries.filter(row => row.kind === 'meal').filter(row => localDay(row.at) === day.date)
        .sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).slice(0, 8)
        .map(row => ({ time: time(row.at), description: row.description.slice(0, 160) })),
      drinksMl: day.drinksMl,
      sleepHours: hours(day.sleepMinutes),
      bedTime: night ? time(night.bedAt) : null,
      wakeTime: night ? time(night.at) : null,
      symptoms: day.symptoms,
      hunger: day.hunger,
      anxiety: day.anxiety,
    }
  })
}
