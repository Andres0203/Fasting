import type { JournalEntry } from '../../data/schemas/journal'
import type { KitchenRecord } from '../../data/schemas/kitchen'
import { lastDays, localDay } from '../journal/summary'
import { learns } from '../learning/areas'
import { routines } from '../learning/routines'
import { weekOf } from './constancy'

/**
 * The one door between what Ritmo learns and what the companion says. Each item states how sure it
 * is, so a pattern is never voiced as a fact. Worked out on the device; no request is made.
 */
export type Insight = {
  id: 'hard-moment' | 'belly' | 'night-hunger' | 'short-sleep' | 'not-filling' | 'different-day' | 'planning'
  kind: 'fact' | 'confirmed' | 'pattern' | 'hypothesis'
  /** Extra words taken from the person's own records. */
  detail: string
}

export const sources: Record<Insight['kind'], string> = {
  fact: 'De tus registros', confirmed: 'Me lo dijiste', pattern: 'Lo observo en tus registros; puede no ser así',
  hypothesis: 'Es solo una idea',
}

/** How long a kind of message stays away after the person asks for fewer. */
export const quietDays = 30
/** Accompaniment in a hard moment is not a notice to be dismissed. */
export const dismissable = (id: Insight['id']) => id !== 'hard-moment' && id !== 'belly'

export function insights(entries: readonly JournalEntry[], kitchen: readonly KitchenRecord[], today: string): Insight[] {
  const found: Insight[] = []
  const hunger = learns(kitchen, 'appetite')
  const moods = entries.flatMap(row => row.kind === 'mood' ? [row] : [])
  const hard = moods.some(row => localDay(row.at) === today && ((row.anxiety ?? 0) >= 4 || (row.hunger ?? 0) >= 4))
  if (hard) {
    // Something the person tried before and wrote down how it went.
    const tried = hunger ? moods.filter(row => row.strategy && row.outcome && localDay(row.at) < today)
      .sort((a, b) => b.at.localeCompare(a.at))[0] : undefined
    found.push({ id: 'hard-moment', kind: 'fact', detail: tried ? `La vez pasada probaste «${tried.strategy}» y anotaste: «${tried.outcome}».` : '' })
  }
  if (entries.some(row => row.kind === 'digestion' && localDay(row.at) === today && row.symptoms.some(key => key !== 'none'))) {
    found.push({ id: 'belly', kind: 'fact', detail: '' })
  }
  const recent = new Set(lastDays(today, 14))
  const nights = new Set(moods.filter(row => {
    const hour = new Date(row.at).getHours()
    return recent.has(localDay(row.at)) && (row.hunger ?? 0) >= 4 && (hour >= 21 || hour < 5)
  }).map(row => localDay(row.at)))
  if (hunger && nights.size >= 3) found.push({ id: 'night-hunger', kind: 'pattern', detail: '' })

  const night = entries.find(row => row.kind === 'sleep' && localDay(row.at) === today)
  if (hunger && night?.kind === 'sleep' && Date.parse(night.at) - Date.parse(night.bedAt) < 6 * 3_600_000) {
    found.push({ id: 'short-sleep', kind: 'fact', detail: '' })
  }
  if (learns(kitchen, 'cooking') && kitchen.filter(row => row.kind === 'cooked' && row.satiety === 'hungry' && recent.has(row.date)).length >= 2) {
    found.push({ id: 'not-filling', kind: 'fact', detail: '' })
  }
  // Weekends only, and only when the records show they really run on other hours.
  const weekend = [0, 6].includes(new Date(`${today}T12:00:00Z`).getUTCDay())
  if (weekend && learns(kitchen, 'routines') && routines(entries, [], today).some(row =>
    row.id === 'week' && row.lines.some(line => /más (tarde|temprano)/.test(line)))) {
    found.push({ id: 'different-day', kind: 'pattern', detail: '' })
  }

  const week = weekOf(today)
  const previous = weekOf(lastDays(week, 2)[1])
  const planned = (monday: string) => kitchen.filter(row => row.kind === 'plan' && weekOf(localDay(row.createdAt)) === monday).length
  if (planned(week) >= 2 && planned(week) > planned(previous)) found.push({ id: 'planning', kind: 'fact', detail: '' })
  return found
}
