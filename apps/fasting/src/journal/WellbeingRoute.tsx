import { GlassCard } from '../../../../packages/shared-ui/components'
import { EntryList } from './EntryList'
import { digestionForm, moodForm, symptomLabels, triggerLabels } from './forms'
import { useDisplay, type ApplyAppearance } from './useDisplay'
import { useJournal } from './useJournal'

export default function WellbeingRoute({ applyAppearance }: { applyAppearance: ApplyAppearance }) {
  const journal = useJournal()
  useDisplay(applyAppearance)
  const data = journal.data
  return (
    <>
      <p className="text-muted">Muestra local. Usa solo datos ficticios.</p>
      {journal.error && <p role="alert">{journal.error}</p>}
      <p role="status">{journal.notice}</p>
      {data ? (
        <>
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
          <GlassCard className="space-y-4" aria-labelledby="digestion-heading">
            <h2 id="digestion-heading">Digestión</h2>
            <p>Registro personal. No diagnostica ni atribuye causas.</p>
            <EntryList form={digestionForm} journal={journal} rows={data.entries.filter(row => row.kind === 'digestion')}
              addLabel="Registrar digestión" empty="Sin registros de digestión."
              summarize={row => (
                <>
                  <p className="font-medium">{row.symptoms.map(key => symptomLabels[key]).join(', ') || 'Deposición'}</p>
                  <p>{[row.intensity !== null && `Intensidad ${row.intensity}/10`,
                    row.durationMinutes !== null && `${row.durationMinutes} min`,
                    row.bristol !== null && `Bristol ${row.bristol}`].filter(Boolean).join(' · ')}</p>
                </>
              )} />
          </GlassCard>
        </>
      ) : !journal.error && <GlassCard><p>Abriendo tus registros…</p></GlassCard>}
    </>
  )
}
