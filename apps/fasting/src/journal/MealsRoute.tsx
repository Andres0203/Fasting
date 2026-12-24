import { useState } from 'react'
import { GlassCard, SecondaryButton } from '../../../../packages/shared-ui/components'
import type { EntryOf } from '../data/schemas/journal'
import { toLocalInput } from '../domain/fasting/timer'
import { knownMeals } from '../domain/journal/known-meals'
import { lastDays, localDay } from '../domain/journal/summary'
import { dayLabel, PeriodTabs } from './PeriodTabs'
import { KitchenPanel, kitchenTabs, type KitchenTab } from '../kitchen/KitchenPanel'
import { EntryList, Section, type Values } from './EntryList'
import { digestionForm, digestionSummary, mealForm, mealLabels } from './forms'
import { MealAssist } from './MealAssist'
import { MealPhoto } from './MealPhoto'
import { MenuAdvisor } from './MenuAdvisor'
import { useDisplay, type ApplyAppearance } from './useDisplay'
import { useJournal, type Journal } from './useJournal'

const energy = (row: EntryOf<'meal'>) => {
  const values = [row.kcalMin, row.kcalMax].filter(value => value !== null)
  return values.length === 0 ? null : `${[...new Set(values)].join('–')} kcal aprox.`
}

function summarize(row: EntryOf<'meal'>, showCalories: boolean) {
  return (
    <>
      {row.type && <p className="font-medium">{mealLabels[row.type]}</p>}
      <p>{row.description}</p>
      {row.portion && <p>Porción: {row.portion}</p>}
      {showCalories && energy(row) && <p>{energy(row)}</p>}
    </>
  )
}

function Reaction({ meal, journal }: { meal: EntryOf<'meal'>; journal: Journal }) {
  const rows = journal.data!.entries.filter(row => row.kind === 'digestion').filter(row => row.mealId === meal.id)
  return (
    <section className="reaction space-y-2" aria-label={`Cómo te cayó: ${meal.description}`}>
      <EntryList form={digestionForm} journal={journal} rows={rows} scope={{ mealId: meal.id }}
        summarize={digestionSummary} addLabel="¿Cómo te cayó?" empty="" />
    </section>
  )
}

// Hidden figures are still kept when a record is edited; only their fields disappear.
const mealFormWithoutEnergy = { ...mealForm, fields: mealForm.fields.filter(field => !field.name.startsWith('kcal')) }

export default function MealsRoute({ applyAppearance }: { applyAppearance: ApplyAppearance }) {
  const journal = useJournal()
  // Figures stay hidden until the profile says otherwise.
  const showCalories = useDisplay(applyAppearance)?.visible('calories') ?? false
  const [day, setDay] = useState('')
  const [period, setPeriod] = useState(7)
  const [tab, setTab] = useState<'diary' | KitchenTab>('diary')
  const today = localDay(new Date().toISOString())
  const data = journal.data
  const base = showCalories ? mealForm : mealFormWithoutEnergy
  return (
    <>
      {journal.error && <p role="alert">{journal.error}</p>}
      <p role="status">{journal.notice}</p>
      <div className="period-tabs" role="group" aria-label="Secciones de Comidas">
        {Object.entries({ diary: 'Diario', ...kitchenTabs }).map(([key, label]) => (
          <button type="button" key={key} aria-pressed={tab === key} onClick={() => setTab(key as typeof tab)}>{label}</button>
        ))}
      </div>
      {tab !== 'diary' ? <KitchenPanel tab={tab} journal={journal} today={today} /> : data ? (() => {
        const meals = data.entries.filter(row => row.kind === 'meal')
        const on = (date: string) => meals.filter(row => localDay(row.at) === date)
        const form = {
          ...base,
          assist: (values: Values, fill: (changes: Values) => void) =>
            <MealAssist entries={data.entries} values={values} fill={fill} showCalories={showCalories} />,
        }
        const usual = knownMeals(data.entries).slice(0, 8)
        const pending = data.drafts.some(row => row.kind === 'meal')
        return (
          <>
          <GlassCard className="space-y-4" aria-labelledby="meals-heading">
            <MealPhoto journal={journal} showCalories={showCalories} heading={<h2 id="meals-heading">Comidas de hoy</h2>} />
            <p className="text-muted">Anotar cómo te cayó una comida no significa que ella lo causara.</p>
            <EntryList form={form} journal={journal} rows={on(today)}
              summarize={row => summarize(row, showCalories)}
              extra={row => <Reaction meal={row} journal={journal} />}
              addLabel="Registrar comida" empty="Sin comidas registradas hoy. No hace falta pesar nada.">
              {list => (<>
                {usual.length > 0 && (
                  <Section title="Repetir una comida">{() => (
                    <>
                      <p className="text-muted">Usa los datos guardados, sin nuevo análisis. Revisa y guarda.</p>
                      {pending && <p className="text-muted">Primero guarda o descarta la comida que tienes a medias.</p>}
                      {usual.map(({ meal, times }) => (
                        <SecondaryButton key={meal.id} className="known-meal" disabled={pending || journal.busy} onClick={() => {
                          journal.keepDraft({
                            kind: 'meal', entryId: null, revision: null,
                            values: { ...mealForm.toValues(meal), at: toLocalInput(new Date().toISOString()), notes: '' },
                          })
                          document.getElementById('meals-heading')?.scrollIntoView({ block: 'start' })
                        }}>
                          {[meal.description, meal.portion, showCalories && energy(meal), times > 1 && `${times} veces`]
                            .filter(Boolean).join(' · ')}
                        </SecondaryButton>
                      ))}
                    </>
                  )}</Section>
                )}
                <Section title="Días anteriores">{() => (
                  <>
                    <PeriodTabs value={period} onChange={setPeriod} options={[[7, 'Semana'], [30, 'Mes']]} />
                    {(() => {
                      const days = lastDays(today, period).slice(1).filter(date => on(date).length > 0)
                      return days.length === 0 ? <p>Sin comidas registradas en ese periodo.</p> : days.map(date => (
                        <div key={date} className="space-y-2">
                          <h3>{dayLabel(date)}</h3>
                          {list(on(date), '')}
                        </div>
                      ))
                    })()}
                  </>
                )}</Section>
                <Section title="Buscar un día">{() => (
                  <>
                    <label className="profile-field">Día
                      <input type="date" value={day} max={today} onChange={event => setDay(event.target.value)} />
                    </label>
                    {day !== '' && list(on(day), 'Sin comidas registradas ese día.')}
                  </>
                )}</Section>
              </>)}
            </EntryList>
          </GlassCard>
          <GlassCard className="space-y-3" aria-labelledby="menu-heading">
            <h2 id="menu-heading">En un restaurante</h2>
            <Section title="Elegir del menú">{() => <MenuAdvisor journal={journal} showCalories={showCalories} />}</Section>
          </GlassCard>
          </>
        )
      })() : !journal.error && <GlassCard><p>Abriendo tus registros…</p></GlassCard>}
    </>
  )
}
