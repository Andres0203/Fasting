import { useState } from 'react'
import { GlassCard } from '../../../../packages/shared-ui/components'
import type { EntryOf } from '../data/schemas/journal'
import { localDay } from '../domain/journal/summary'
import { EntryList, Section } from './EntryList'
import { mealForm, mealLabels } from './forms'
import { useDisplay, type ApplyAppearance } from './useDisplay'
import { useJournal } from './useJournal'

function summarize(row: EntryOf<'meal'>) {
  return (
    <>
      {row.type && <p className="font-medium">{mealLabels[row.type]}</p>}
      <p>{row.description}</p>
      {row.portion && <p>Porción: {row.portion}</p>}
    </>
  )
}

export default function MealsRoute({ applyAppearance }: { applyAppearance: ApplyAppearance }) {
  const journal = useJournal()
  useDisplay(applyAppearance)
  const [day, setDay] = useState('')
  const today = localDay(new Date().toISOString())
  const data = journal.data
  return (
    <>
      <p className="text-muted">Muestra local. Usa solo datos ficticios.</p>
      {journal.error && <p role="alert">{journal.error}</p>}
      <p role="status">{journal.notice}</p>
      {data ? (() => {
        const meals = data.entries.filter(row => row.kind === 'meal')
        const on = (date: string) => meals.filter(row => localDay(row.at) === date)
        return (
          <GlassCard className="space-y-4" aria-labelledby="meals-heading">
            <h2 id="meals-heading">Comidas de hoy</h2>
            <EntryList form={mealForm} journal={journal} rows={on(today)} summarize={summarize}
              addLabel="Registrar comida" empty="Sin comidas registradas hoy. No hace falta pesar nada.">
              {list => (
                <Section title="Buscar un día">{() => (
                  <>
                    <label className="profile-field">Día
                      <input type="date" value={day} max={today} onChange={event => setDay(event.target.value)} />
                    </label>
                    {day !== '' && list(on(day), 'Sin comidas registradas ese día.')}
                  </>
                )}</Section>
              )}
            </EntryList>
          </GlassCard>
        )
      })() : !journal.error && <GlassCard><p>Abriendo tus registros…</p></GlassCard>}
    </>
  )
}
