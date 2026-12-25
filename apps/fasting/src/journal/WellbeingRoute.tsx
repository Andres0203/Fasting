import { GlassCard } from '../../../../packages/shared-ui/components'
import { EntryList } from './EntryList'
import { digestionForm, digestionSummary, moodForm, sleepForm, triggerLabels } from './forms'
import { Observed } from './Observed'
import { Report } from './Report'
import { minutesLabel } from '../domain/journal/summary'
import { useDisplay, type ApplyAppearance } from './useDisplay'
import { useJournal } from './useJournal'

export default function WellbeingRoute({ applyAppearance }: { applyAppearance: ApplyAppearance }) {
  const journal = useJournal()
  const showSleep = useDisplay(applyAppearance)?.visible('sleep') ?? false
  const data = journal.data
  return (
    <>
      {journal.error && <p role="alert">{journal.error}</p>}
      <p role="status">{journal.notice}</p>
      {data ? (
        <>
          <GlassCard className="space-y-4" aria-labelledby="digestion-heading">
            <h2 id="digestion-heading">Digestión</h2>
            <p>Registro personal. No diagnostica ni atribuye causas.</p>
            <EntryList form={digestionForm} journal={journal} rows={data.entries.filter(row => row.kind === 'digestion')}
              addLabel="Registrar digestión" empty="Sin registros de digestión."
              summarize={row => {
                const meal = data.entries.find(entry => entry.kind === 'meal' && entry.id === row.mealId)
                return (
                  <>
                    {digestionSummary(row)}
                    {meal?.kind === 'meal' && <p className="text-muted">Después de: {meal.description}</p>}
                  </>
                )
              }} />
          </GlassCard>
          <GlassCard className="space-y-4" aria-labelledby="mood-heading">
            <h2 id="mood-heading">Hambre y ansiedad</h2>
            <p>Comer con regularidad está bien; no necesitas prolongar un ayuno. Si el hambre intensa, la ansiedad
              o la sensación de perder el control se repiten, consulta a un profesional.</p>
            <EntryList form={moodForm} journal={journal} rows={data.entries.filter(row => row.kind === 'mood')}
              addLabel="Registrar hambre o ansiedad" empty="Sin registros. Puedes omitirlos cuando quieras."
              summarize={row => (
                <>
                  <p className="font-medium">{[row.hunger && `Hambre ${row.hunger}/5`, row.anxiety && `Ansiedad ${row.anxiety}/5`].filter(Boolean).join(' · ')}</p>
                  {[row.emotion, row.context, row.foods, row.triggers.map(key => triggerLabels[key]).join(', '), row.strategy, row.outcome]
                    .filter(Boolean).map((line, index) => <p key={index}>{line}</p>)}
                </>
              )} />
          </GlassCard>
          <GlassCard className="space-y-4" aria-labelledby="sleep-heading">
            <h2 id="sleep-heading">Sueño</h2>
            <EntryList form={sleepForm} journal={journal} rows={data.entries.filter(row => row.kind === 'sleep')}
              addLabel="Registrar sueño" empty="Sin registros de sueño."
              summarize={row => <p className="font-medium">{showSleep
                ? [minutesLabel((Date.parse(row.at) - Date.parse(row.bedAt)) / 60_000), row.quality && `calidad ${row.quality}/5`].filter(Boolean).join(' · ')
                : 'Sueño registrado'}</p>} />
          </GlassCard>
          <Observed entries={data.entries} />
          <Report entries={data.entries} />
        </>
      ) : !journal.error && <GlassCard><p>Abriendo tus registros…</p></GlassCard>}
    </>
  )
}
