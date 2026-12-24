import { GlassCard } from '../../../../packages/shared-ui/components'
import { weightSummary } from '../domain/journal/summary'
import { EntryList } from './EntryList'
import { measureForm, measureLabels, weightForm } from './forms'
import { Routines } from './Routines'
import { useDisplay, type ApplyAppearance } from './useDisplay'
import { useJournal } from './useJournal'
import { WeightChart } from './WeightChart'

const kg = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 1 })
const signed = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 1, signDisplay: 'exceptZero' })

export default function ProgressRoute({ applyAppearance }: { applyAppearance: ApplyAppearance }) {
  const journal = useJournal()
  const display = useDisplay(applyAppearance)
  const visible = display?.visible
  const data = journal.data
  const weights = data?.entries.filter(row => row.kind === 'weight') ?? []
  const measures = data?.entries.filter(row => row.kind === 'measure') ?? []
  const show = visible?.('weight_measurements') ?? false
  const summary = weightSummary(weights)

  return (
    <>
      {journal.error && <p role="alert">{journal.error}</p>}
      <p role="status">{journal.notice}</p>
      {data && visible ? (
        <>
          {!show && <p>Cifras de peso y medidas ocultas. Puedes seguir registrando.</p>}
          <GlassCard className="space-y-4" aria-labelledby="weight-heading">
            <h2 id="weight-heading">Peso</h2>
            {show && display?.goalKg != null && <p>Peso objetivo: {kg.format(display.goalKg)} kg</p>}
            {show && summary && (
              <>
                <dl className="fast-facts">
                  <div><dt>Último registro</dt><dd>{kg.format(summary.latest)} kg</dd></div>
                  <div><dt>Promedio de 7 días ({summary.count})</dt><dd>{kg.format(summary.average)} kg</dd></div>
                  {summary.change !== null && <div><dt>Cambio desde el primero</dt><dd>{signed.format(summary.change)} kg</dd></div>}
                </dl>
                <WeightChart entries={weights} />
              </>
            )}
            <EntryList form={weightForm} journal={journal} rows={weights} addLabel="Registrar peso"
              empty="Sin registros de peso."
              summarize={row => <p className="font-medium">{show ? `${kg.format(row.value)} kg` : 'Peso registrado'}</p>} />
          </GlassCard>
          <GlassCard className="space-y-4" aria-labelledby="measure-heading">
            <h2 id="measure-heading">Medidas</h2>
            <EntryList form={measureForm} journal={journal} rows={measures} addLabel="Registrar medida"
              empty="Sin registros de medidas."
              summarize={row => <p className="font-medium">{measureLabels[row.type]}{show && ` · ${kg.format(row.value)} cm`}</p>} />
          </GlassCard>
          <Routines entries={data.entries} visible={visible} />
        </>
      ) : !journal.error && <GlassCard><p>Abriendo tus registros…</p></GlassCard>}
    </>
  )
}
