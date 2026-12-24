import type { FastSession } from '../../data/schemas/fast-session'
import { mealTypes, type JournalEntry } from '../../data/schemas/journal'
import { lastDays, localDay, minutesLabel, usualTime } from '../journal/summary'

/**
 * Habits of the last six weeks, worked out from the records and never stored. Each one says how
 * much data it needs and keeps quiet until it has it. Today is left out: it is not over.
 */
export const routineDays = 42
/** A meal or drink before this hour belongs to the previous day, so late nights are not split. */
const dayStartsAt = 5
const notableMinutes = 45
const notableMl = 200

export type RoutineId = 'times' | 'week' | 'spread' | 'window' | 'moments' | 'night' | 'drinks' | 'trend' | 'fasts' | 'sleep'
export type Routine = {
  id: RoutineId
  title: string
  /** What each requirement counts, how many there are and how many are needed. */
  needs: { label: string; have: number; need: number }[]
  /** Empty until every requirement is met. */
  lines: string[]
}

const dayOf = (instant: string) => localDay(new Date(Date.parse(instant) - dayStartsAt * 3_600_000).toISOString())
const hourOf = (instant: string) => new Date(instant).getHours()
const median = (values: readonly number[]) => {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = sorted.length >> 1
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}
const clock = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))
/** Minutes between two clock times, the short way round. */
const apart = (a: string, b: string) => {
  const gap = Math.abs(clock(a) - clock(b))
  return Math.min(gap, 1440 - gap)
}
const minutesBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 60_000
const isWeekend = (date: string) => [0, 6].includes(new Date(`${date}T12:00:00Z`).getUTCDay())
const later = (a: string, b: string) => ((clock(a) - clock(b) + 2160) % 1440) - 720

/** "Around 13:00", and how many days fall within an hour of it. */
function around(instants: readonly string[]) {
  const usual = usualTime(instants)
  if (!usual) return 'sin una hora habitual'
  const near = instants.filter(instant => apart(usual, usualTime([instant])!) <= 60).length
  return `hacia las ${usual} (${near} de ${instants.length} días a menos de una hora)`
}

const partsOfDay = [['mañana (5 a 12)', 5, 12], ['tarde (12 a 19)', 12, 19], ['noche (19 a 5)', 19, 29]] as const
const partOf = (instant: string) => partsOfDay.findIndex(([, from, to]) => {
  const hour = (hourOf(instant) + 24 - dayStartsAt) % 24 + dayStartsAt
  return hour >= from && hour < to
})

export function routines(entries: readonly JournalEntry[], fasts: readonly FastSession[], today: string): Routine[] {
  const dates = new Set(lastDays(today, routineDays + 1).slice(1))
  const group = <T extends { at: string }>(rows: readonly T[]) => {
    const days = new Map<string, T[]>()
    for (const row of [...rows].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))) {
      const date = dayOf(row.at)
      if (dates.has(date)) days.set(date, [...days.get(date) ?? [], row])
    }
    return days
  }
  const meals = group(entries.filter(row => row.kind === 'meal'))
  const drinks = group(entries.filter(row => row.kind === 'beverage'))
  const mealDays = [...meals]
  const all = mealDays.flatMap(([, rows]) => rows)
  const firsts = mealDays.map(([, rows]) => rows[0].at)
  const lasts = mealDays.map(([, rows]) => rows.at(-1)!.at)
  const finished = fasts.filter(row => row.endedAt !== null && dates.has(dayOf(row.endedAt)))

  const routine = (id: RoutineId, title: string, needs: Routine['needs'], lines: () => string[]): Routine =>
    ({ id, title, needs, lines: needs.every(row => row.have >= row.need) ? lines() : [] })
  const withMeals = (need: number) => [{ label: 'días con comidas', have: mealDays.length, need }]

  const weekdays = mealDays.filter(([date]) => !isWeekend(date))
  const weekends = mealDays.filter(([date]) => isWeekend(date))
  const windows = mealDays.filter(([, rows]) => rows.length > 1)
    .map(([, rows]) => minutesBetween(rows[0].at, rows.at(-1)!.at))
  const typed = mealDays.filter(([, rows]) => rows.some(row => row.type))
  const drinkTotals = [...drinks].map(([date, rows]) => ({ date, total: rows.reduce((sum, row) => sum + row.volumeMl, 0) }))

  // The last two weeks against the two before.
  const recent = new Set(lastDays(today, 15).slice(1))
  const before = new Set(lastDays(today, 29).slice(15))
  const inside = (set: Set<string>) => mealDays.filter(([date]) => set.has(date))

  // A night belongs to the day before the person woke up: what was eaten then is its dinner.
  const nights = entries.filter(row => row.kind === 'sleep').flatMap(night => {
    const dinner = meals.get(dayOf(night.bedAt))?.at(-1)
    if (!dinner) return []
    const hour = hourOf(dinner.at)
    return [{ late: hour >= 21 || hour < dayStartsAt, slept: minutesBetween(night.bedAt, night.at) }]
  })
  const late = nights.filter(row => row.late)
  const early = nights.filter(row => !row.late)

  return [
    routine('times', 'Horarios de comida', withMeals(7), () => [
      `Primera comida ${around(firsts)}.`,
      `Última comida ${around(lasts)}.`,
    ]),
    routine('week', 'Entre semana y fin de semana', [
      { label: 'días de lunes a viernes con comidas', have: weekdays.length, need: 5 },
      { label: 'días de fin de semana con comidas', have: weekends.length, need: 3 },
    ], () => ([['Primera', 0], ['Última', -1]] as const).map(([label, index]) => {
      const week = usualTime(weekdays.map(([, rows]) => rows.at(index)!.at))
      const end = usualTime(weekends.map(([, rows]) => rows.at(index)!.at))
      if (!week || !end) return `${label} comida: sin una hora habitual para comparar.`
      const gap = later(end, week)
      return `${label} comida: entre semana hacia las ${week}, fin de semana hacia las ${end}${
        Math.abs(gap) < notableMinutes ? ' (parecido).' : ` (${minutesLabel(Math.abs(gap))} ${gap > 0 ? 'más tarde' : 'más temprano'}).`}`
    })),
    routine('spread', 'Cuántas veces y cuándo', withMeals(7), () => [
      `Sueles registrar ${median(mealDays.map(([, rows]) => rows.length))} comidas al día.`,
      `De ${all.length} comidas: ${partsOfDay.map(([label], index) =>
        `${all.filter(row => partOf(row.at) === index).length} en la ${label}`).join(', ')}.`,
    ]),
    routine('window', 'Ventana de alimentación', [{ label: 'días con dos o más comidas', have: windows.length, need: 7 }], () => [
      `Entre la primera y la última comida suelen pasar ${minutesLabel(median(windows))}.`,
      `Ha ido de ${minutesLabel(Math.min(...windows))} a ${minutesLabel(Math.max(...windows))}.`,
    ]),
    routine('moments', 'Momentos anotados', [{ label: 'días indicando el momento', have: typed.length, need: 7 }], () => [
      ...mealTypes.map((type, index) => `${['Desayuno', 'Almuerzo', 'Cena', 'Merienda'][index]}: ${
        typed.filter(([, rows]) => rows.some(row => row.type === type)).length} de ${typed.length} días.`),
      'Que no esté anotado no significa que no hayas comido.',
    ]),
    routine('night', 'Comer de noche', withMeals(7), () => {
      const days = mealDays.filter(([, rows]) => rows.some(row => hourOf(row.at) >= 22 || hourOf(row.at) < dayStartsAt)).length
      return [days ? `Comiste algo entre las 22:00 y las 5:00 en ${days} de ${mealDays.length} días.`
        : `Sin comidas entre las 22:00 y las 5:00 en ${mealDays.length} días.`]
    }),
    routine('drinks', 'Bebidas', [{ label: 'días con bebidas', have: drinkTotals.length, need: 7 }], () => {
      const rows = [...drinks].flatMap(([, value]) => value)
      const volume = partsOfDay.map((_, index) => rows.filter(row => partOf(row.at) === index)
        .reduce((sum, row) => sum + row.volumeMl, 0))
      return [
        `En un día con registro sueles anotar ${Math.round(median(drinkTotals.map(row => row.total)))} ml.`,
        `Donde más bebes es en la ${partsOfDay[volume.indexOf(Math.max(...volume))][0]}.`,
      ]
    }),
    routine('trend', 'Qué ha cambiado', [
      { label: 'días con comidas en las últimas dos semanas', have: inside(recent).length, need: 7 },
      { label: 'días con comidas en las dos anteriores', have: inside(before).length, need: 7 },
    ], () => {
      const now = usualTime(inside(recent).map(([, rows]) => rows.at(-1)!.at))
      const then = usualTime(inside(before).map(([, rows]) => rows.at(-1)!.at))
      const gap = now && then ? later(now, then) : 0
      const lines = [Math.abs(gap) < notableMinutes ? 'La hora de la última comida se mantiene.'
        : `La última comida ahora es ${minutesLabel(Math.abs(gap))} ${gap > 0 ? 'más tarde' : 'más temprano'} que antes.`]
      const water = (set: Set<string>) => drinkTotals.filter(row => set.has(row.date)).map(row => row.total)
      const [newer, older] = [water(recent), water(before)]
      if (newer.length >= 7 && older.length >= 7) {
        const change = Math.round(median(newer) - median(older))
        lines.push(Math.abs(change) < notableMl ? 'Lo que bebes se mantiene.'
          : `Anotas ${Math.abs(change)} ml ${change > 0 ? 'más' : 'menos'} de bebida al día.`)
      }
      return lines
    }),
    routine('fasts', 'Tus ayunos', [{ label: 'ayunos terminados', have: finished.length, need: 5 }], () => [
      `Suelen empezar ${usualTime(finished.map(row => row.startedAt)) ? `hacia las ${usualTime(finished.map(row => row.startedAt))}` : 'a horas variadas'}.`,
      `Duración habitual: ${minutesLabel(median(finished.map(row => minutesBetween(row.startedAt, row.endedAt!))))}.`,
    ]),
    routine('sleep', 'Cena y sueño', [
      { label: 'noches después de cenar antes de las 21:00', have: early.length, need: 5 },
      { label: 'noches después de cenar a las 21:00 o más tarde', have: late.length, need: 5 },
    ], () => {
      const [soon, after] = [median(early.map(row => row.slept)), median(late.map(row => row.slept))]
      return [
        `Cenando antes de las 21:00 sueles dormir ${minutesLabel(soon)}; más tarde, ${minutesLabel(after)}.`,
        Math.abs(soon - after) < 30 ? 'La diferencia es pequeña.' : 'Es una coincidencia en tus registros, no una causa.',
      ]
    }),
  ]
}

/** "3 de 7 días con comidas" for each requirement still missing. */
export const missing = (routine: Routine) => routine.needs.filter(row => row.have < row.need)
  .map(row => `${row.have} de ${row.need} ${row.label}`)
