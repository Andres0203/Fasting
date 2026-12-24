import { GlassCard } from '../../../../packages/shared-ui/components'
import type { FastSession } from '../data/schemas/fast-session'
import type { AppearancePreference } from '../data/schemas/preferences'
import { spanLabel } from '../domain/fasting/timer'
import { daySummary } from '../domain/journal/summary'
import { symptomLabels } from '../journal/forms'
import { useDisplay, type ApplyAppearance } from '../journal/useDisplay'
import { useJournal } from '../journal/useJournal'

const number = new Intl.NumberFormat('es-CO', { useGrouping: 'always' })

type Props = {
  active: FastSession | null
  history: FastSession[]
  now: number
  today: string
  applyAppearance: (value: Pick<AppearancePreference, 'theme' | 'motion' | 'transparency'>) => void
}

/** What has been recorded today. It only reports; nothing is scored or compared with a target. */
export function DaySummary({ active, history, now, today, applyAppearance }: Props) {
  const journal = useJournal()
  const display = useDisplay(applyAppearance as ApplyAppearance)
  if (!journal.data || !display) return null
  const day = daySummary(journal.data.entries, today)
  // Rows are newest first: the first one that ended today.
  const last = history.find(row => day.isToday(row.endedAt!))
  const fasting = active ? `En curso · ${spanLabel(active.startedAt, new Date(Math.max(now, Date.parse(active.startedAt))).toISOString())}`
    : last ? `Completado · ${spanLabel(last.startedAt, last.endedAt!)}` : 'Sin ayuno hoy'
  const feelings = [
    ...day.symptoms.map(key => symptomLabels[key]),
    ...(day.hunger === null ? [] : [`Hambre ${day.hunger}/5`]),
    ...(day.anxiety === null ? [] : [`Ansiedad ${day.anxiety}/5`]),
  ]
  return (
    <GlassCard className="space-y-3" aria-labelledby="summary-heading">
      <h2 id="summary-heading">Tu día</h2>
      <dl className="fast-facts">
        <div><dt>Ayuno</dt><dd>{fasting}</dd></div>
        <div><dt>Comidas registradas</dt>
          <dd>{day.meals === 0 ? 'Sin registros' : day.meals}</dd></div>
        {display.visible('calories') && day.kcal && (
          <div><dt>Calorías aproximadas</dt>
            <dd>{number.format(day.kcal.min)}{day.kcal.max !== day.kcal.min && `–${number.format(day.kcal.max)}`} kcal
              {day.kcal.meals < day.meals && ` (${day.kcal.meals} de ${day.meals} comidas)`}</dd></div>
        )}
        {display.visible('hydration') && (
          <div><dt>Líquidos</dt><dd>{number.format(day.drinksMl)} ml</dd></div>
        )}
        <div><dt>Cómo te sentiste</dt>
          <dd>{feelings.join(', ') || 'Sin registro'}</dd></div>
      </dl>
    </GlassCard>
  )
}
