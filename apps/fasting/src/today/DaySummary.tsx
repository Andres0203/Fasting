import { Pencil } from 'lucide-react'
import { useState, type MouseEventHandler, type ReactNode } from 'react'
import { GlassCard, SecondaryButton } from '../../../../packages/shared-ui/components'
import type { FastSession } from '../data/schemas/fast-session'
import type { AppearancePreference } from '../data/schemas/preferences'
import { backupReminder, lastBackupKey } from '../domain/backup/reminder'
import { spanLabel } from '../domain/fasting/timer'
import { daySummary, minutesLabel, periodSummary } from '../domain/journal/summary'
import { nextMeal } from '../domain/kitchen/plan'
import { useKitchen } from '../kitchen/useKitchen'
import { Section } from '../journal/EntryList'
import { patternsContext } from '../domain/ai/context'
import { mealLabels, symptomLabels } from '../journal/forms'
import { dayLabel, PeriodTabs } from '../journal/PeriodTabs'
import { useDisplay, type ApplyAppearance } from '../journal/useDisplay'
import { useJournal } from '../journal/useJournal'
import { profilePaths, shellDestinations } from '../shell-paths'
import { PatternsCard } from './PatternsCard'

const number = new Intl.NumberFormat('es-CO', { useGrouping: 'always', maximumFractionDigits: 0 })
const decimal = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 1 })
const range = (min: number, max: number) =>
  `${number.format(min)}${Math.round(max) !== Math.round(min) ? `–${number.format(max)}` : ''} kcal`

type Props = {
  active: FastSession | null
  history: FastSession[]
  now: number
  today: string
  navigate: MouseEventHandler<HTMLAnchorElement>
  editFasting: () => void
  applyAppearance: (value: Pick<AppearancePreference, 'theme' | 'motion' | 'transparency'>) => void
}

function Row({ label, children, edit }: { label: string; children: ReactNode; edit?: ReactNode }) {
  return (
    <div className="summary-row">
      <div><dt>{label}</dt><dd>{children}</dd></div>
      {edit ?? <span className="summary-gap" />}
    </div>
  )
}

const pencil = <Pencil size={18} strokeWidth={1.7} aria-hidden="true" />

/** What has been recorded. It only reports; nothing is scored or compared with a target. */
export function DaySummary({ active, history, now, today, navigate, editFasting, applyAppearance }: Props) {
  const journal = useJournal()
  const kitchen = useKitchen()
  const display = useDisplay(applyAppearance as ApplyAppearance)
  const [period, setPeriod] = useState(1)
  if (!journal.data || !display) return null
  const entries = journal.data.entries
  const show = display.visible
  const link = (href: string, label: string) => (
    <a className="button button-secondary round-action" href={href} onClick={navigate} aria-label={label} title={label}>{pencil}</a>
  )
  const button = (label: string, onClick: () => void) => (
    <SecondaryButton className="round-action" aria-label={label} title={label} onClick={onClick}>{pencil}</SecondaryButton>
  )

  function Day() {
    const day = daySummary(entries, today)
    // Rows are newest first: the first one that ended today.
    const last = history.find(row => day.isToday(row.endedAt!))
    const ongoing = active && new Date(Math.max(now, Date.parse(active.startedAt))).toISOString()
    const fasting = active ? `En curso · ${spanLabel(active.startedAt, ongoing!)}`
      : last ? `Completado · ${spanLabel(last.startedAt, last.endedAt!)}` : 'Sin ayuno hoy'
    const next = nextMeal(kitchen.records ?? [], today)
    const night = entries.find(row => row.kind === 'sleep' && day.isToday(row.at))
    const feelings = [
      ...day.symptoms.map(key => symptomLabels[key]),
      ...(day.hunger === null ? [] : [`Hambre ${day.hunger}/5`]),
      ...(day.anxiety === null ? [] : [`Ansiedad ${day.anxiety}/5`]),
    ]
    return (
      <dl className="fast-facts">
        <Row label="Ayuno" edit={active || history.length > 0 ? button('Editar ayuno de hoy', editFasting) : undefined}>{fasting}</Row>
        <Row label="Comidas registradas" edit={link(shellDestinations[1], 'Editar comidas')}>
          {day.meals === 0 ? 'Sin registros' : day.meals}</Row>
        {next && <Row label="Próxima comida" edit={link(shellDestinations[1], 'Ver el plan')}>
          {mealLabels[next.meal]}: {next.description}</Row>}
        {show('calories') && day.kcal && (
          <Row label="Calorías aproximadas">{range(day.kcal.min, day.kcal.max)}
            {day.kcal.meals < day.meals && ` (${day.kcal.meals} de ${day.meals} comidas)`}</Row>
        )}
        {show('hydration') && (
          <Row label="Líquidos" edit={button('Editar líquidos', () =>
            document.getElementById('hydration-heading')?.scrollIntoView({ block: 'start' }))}>
            {number.format(day.drinksMl)} ml</Row>
        )}
        {show('sleep') && (
          <Row label="Sueño" edit={link(shellDestinations[3], 'Editar sueño')}>
            {night?.kind === 'sleep' ? minutesLabel((Date.parse(night.at) - Date.parse(night.bedAt)) / 60_000) : 'Sin registro'}
          </Row>
        )}
        <Row label="Cómo te sentiste" edit={link(shellDestinations[3], 'Editar cómo te sentiste')}>
          {feelings.join(', ') || 'Sin registro'}</Row>
      </dl>
    )
  }

  function Period() {
    const facts = periodSummary(entries, history, today, period)
    if (facts.days.length === 0) return <p>Sin registros en estos {period} días.</p>
    return (
      <>
        <p className="text-muted">Días con registros: {facts.days.length} de {period}. Los promedios usan solo esos días.</p>
        <dl className="fast-facts">
          {facts.fastMinutes !== null && <Row label="Ayunos">{facts.fasts} · promedio {minutesLabel(facts.fastMinutes)}</Row>}
          {facts.meals !== null && <Row label="Comidas por día">{decimal.format(facts.meals)}</Row>}
          {facts.firstMeal && <Row label="Primera comida habitual">{facts.firstMeal}</Row>}
          {facts.lastMeal && <Row label="Última comida habitual">{facts.lastMeal}</Row>}
          {show('calories') && facts.kcal && <Row label="Calorías por día">{range(facts.kcal.min, facts.kcal.max)}</Row>}
          {show('hydration') && facts.drinksMl !== null && <Row label="Líquidos por día">{number.format(facts.drinksMl)} ml</Row>}
          {show('sleep') && facts.sleepMinutes !== null && <Row label="Sueño por noche">{minutesLabel(facts.sleepMinutes)}</Row>}
          {show('sleep') && facts.bedTime && <Row label="Te acuestas hacia">{facts.bedTime}</Row>}
          {show('sleep') && facts.wakeTime && <Row label="Despiertas hacia">{facts.wakeTime}</Row>}
          {facts.symptoms.length > 0 && <Row label="Digestión (días)">
            {facts.symptoms.map(([key, days]) => `${symptomLabels[key]} ${days}`).join(', ')}</Row>}
        </dl>
        <Section title="Día por día">{() => (
          <ol className="fast-history" aria-label="Día por día">
            {facts.days.map(day => (
              <li key={day.date}>
                <p className="font-medium">{dayLabel(day.date)}</p>
                <p>{[
                  day.fastMinutes !== null && `Ayuno ${minutesLabel(day.fastMinutes)}`,
                  day.meals > 0 && `Comidas ${day.meals}`,
                  show('calories') && day.kcal && range(day.kcal.min, day.kcal.max),
                  show('hydration') && day.drinksMl > 0 && `${number.format(day.drinksMl)} ml`,
                  show('sleep') && day.sleepMinutes !== null && `Sueño ${minutesLabel(day.sleepMinutes)}`,
                  ...day.symptoms.map(key => symptomLabels[key]),
                ].filter(Boolean).join(' · ')}</p>
              </li>
            ))}
          </ol>
        )}</Section>
      </>
    )
  }

  const instants = [...entries.map(row => row.at), ...history.map(row => row.startedAt)]
  const reminder = backupReminder(instants.sort((a, b) => Date.parse(a) - Date.parse(b))[0] ?? null,
    localStorage.getItem(lastBackupKey), now)
  return (
    <GlassCard className="space-y-3" aria-labelledby="summary-heading">
      <h2 id="summary-heading">{period === 1 ? 'Tu día' : period === 7 ? 'Tu semana' : 'Tu mes'}</h2>
      <PeriodTabs value={period} onChange={setPeriod} options={[[1, 'Día'], [7, 'Semana'], [30, 'Mes']]} />
      {/* Called, not mounted: a new component each second would close «Día por día». */}
      {period === 1 ? Day() : Period()}
      {period !== 1 && <PatternsCard today={today} days={() => patternsContext(entries, history, today).days} />}
      {reminder && <p>{reminder} <a href={profilePaths.home} onClick={navigate}>Hacer copia</a></p>}
    </GlassCard>
  )
}
