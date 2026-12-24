import type { FastSession } from '../../data/schemas/fast-session'
import { triggerLabels, type EntryOf, type JournalEntry } from '../../data/schemas/journal'
import { lastDays, localDay } from '../journal/summary'
import type { Routine } from './routines'

/** Hunger and the urge to eat next to sleep, fasting and time of day. Coincidences, never causes. */
export type AppetiteId = 'when' | 'sleep-hunger' | 'fast-hunger' | 'night-urge' | 'triggers' | 'strategies'
export type AppetitePattern = Omit<Routine, 'id'> & { id: AppetiteId }

const mean = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length
const one = (value: number) => new Intl.NumberFormat('es-CO', { maximumFractionDigits: 1 }).format(value)
const span = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 60_000

export function appetite(entries: readonly JournalEntry[], fasts: readonly FastSession[], today: string): AppetitePattern[] {
  const dates = new Set(lastDays(today, 42))
  const moods = entries.filter((row): row is EntryOf<'mood'> => row.kind === 'mood').filter(row => dates.has(localDay(row.at)))
  const hungry = moods.filter(row => row.hunger !== null)
  // One value per day, so a day noted many times does not weigh more.
  const daily = new Map<string, number>()
  for (const day of new Set(hungry.map(row => localDay(row.at)))) {
    daily.set(day, mean(hungry.filter(row => localDay(row.at) === day).map(row => row.hunger!)))
  }
  const slept = new Map(entries.flatMap(row => row.kind === 'sleep' ? [[localDay(row.at), span(row.bedAt, row.at)] as const] : []))
  const short = [...daily].filter(([day]) => slept.has(day) && slept.get(day)! < 360).map(([, value]) => value)
  const rested = [...daily].filter(([day]) => slept.has(day) && slept.get(day)! >= 360).map(([, value]) => value)
  const fasted = new Map(fasts.flatMap(row => row.endedAt ? [[localDay(row.endedAt), span(row.startedAt, row.endedAt)] as const] : []))
  const long = [...daily].filter(([day]) => (fasted.get(day) ?? 0) >= 840).map(([, value]) => value)
  const brief = [...daily].filter(([day]) => fasted.has(day) && fasted.get(day)! < 840).map(([, value]) => value)

  const pattern = (id: AppetiteId, title: string, needs: Routine['needs'], lines: () => string[]): AppetitePattern =>
    ({ id, title, needs, lines: needs.every(row => row.have >= row.need) ? lines() : [] })
  const compare = (a: number[], b: number[], first: string, second: string) => [
    `${first}, hambre media ${one(mean(a))} de 5 (${a.length} días); ${second}, ${one(mean(b))} (${b.length} días).`,
    Math.abs(mean(a) - mean(b)) < 0.5 ? 'La diferencia es pequeña.' : 'Es una coincidencia en tus registros, no una causa.',
  ]
  const high = hungry.filter(row => row.hunger! >= 4)
  const night = moods.filter(row => (row.anxiety ?? 0) >= 4 && (new Date(row.at).getHours() >= 21 || new Date(row.at).getHours() < 5))
  const triggers = new Map<EntryOf<'mood'>['triggers'][number], number>()
  for (const row of moods) for (const key of row.triggers) triggers.set(key, (triggers.get(key) ?? 0) + 1)
  const tried = moods.filter(row => row.strategy && row.outcome).sort((a, b) => Date.parse(b.at) - Date.parse(a.at))

  return [
    pattern('when', 'Cuándo aparece más hambre', [{ label: 'registros de hambre', have: hungry.length, need: 7 }], () => {
      if (!high.length) return [`Ningún registro de hambre 4 o 5 en ${hungry.length}.`]
      const parts = [['por la mañana', 5, 12], ['por la tarde', 12, 19], ['por la noche', 19, 29]] as const
      const counts = parts.map(([, from, to]) => high.filter(row => {
        const hour = (new Date(row.at).getHours() + 19) % 24 + 5
        return hour >= from && hour < to
      }).length)
      return [`Hambre 4 o 5: ${parts.map(([label], index) => `${counts[index]} ${label}`).join(', ')}.`]
    }),
    pattern('sleep-hunger', 'Sueño y hambre', [
      { label: 'días con hambre tras dormir menos de 6 h', have: short.length, need: 5 },
      { label: 'días con hambre tras dormir 6 h o más', have: rested.length, need: 5 },
    ], () => compare(short, rested, 'Tras dormir menos de 6 h', 'con 6 h o más')),
    pattern('fast-hunger', 'Ayuno y hambre', [
      { label: 'días con hambre tras ayunos de 14 h o más', have: long.length, need: 5 },
      { label: 'días con hambre tras ayunos más cortos', have: brief.length, need: 5 },
    ], () => [
      ...compare(long, brief, 'Tras ayunos de 14 h o más', 'tras ayunos más cortos'),
      'Comer cuando lo necesitas está bien; no hace falta alargar un ayuno.',
    ]),
    pattern('night-urge', 'Impulsos por la noche', [{ label: 'registros de hambre o ansiedad', have: moods.length, need: 7 }], () => [
      night.length ? `Ansiedad 4 o 5 entre las 21:00 y las 5:00 en ${night.length} de ${moods.length} registros.`
        : `Sin ansiedad alta por la noche en ${moods.length} registros.`,
      ...(night.length >= 3 ? ['Si se repite o sientes que pierdes el control, un profesional puede ayudarte.'] : []),
    ]),
    pattern('triggers', 'Lo que suele acompañar', [{ label: 'registros con desencadenantes', have: moods.filter(row => row.triggers.length).length, need: 5 }], () =>
      [...triggers].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([key, count]) => `${triggerLabels[key]}: ${count} veces.`)),
    pattern('strategies', 'Lo que has probado', [{ label: 'registros con lo que hiciste y cómo resultó', have: tried.length, need: 3 }], () =>
      tried.slice(0, 5).map(row => `${row.strategy} → ${row.outcome}`)),
  ]
}
