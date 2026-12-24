import { useState } from 'react'
import { GlassCard, SecondaryButton } from '../../../../packages/shared-ui/components'
import type { EntryOf } from '../data/schemas/journal'
import { hydrationTotals, localDay } from '../domain/journal/summary'
import { EntryList } from './EntryList'
import { beverageForm, beverageLabels } from './forms'
import { useDisplay, type ApplyAppearance } from './useDisplay'
import { useJournal, type Journal } from './useJournal'

const presets = [150, 250, 330, 500]

function Goal({ journal }: { journal: Journal }) {
  const saved = journal.data!.hydrationGoalMl
  const [value, setValue] = useState(String(saved ?? ''))
  return (
    <form className="space-y-2" noValidate aria-label="Meta de líquidos" onSubmit={event => {
      event.preventDefault()
      const goal = value.trim() ? Number(value) : null
      void journal.write(store => store.setHydrationGoal(goal), goal === null ? 'Meta desactivada.' : 'Meta guardada.')
    }}>
      <label className="profile-field">Meta diaria en ml (opcional; vacía para desactivar)
        <input type="number" inputMode="numeric" value={value} onChange={event => setValue(event.target.value)} />
      </label>
      <SecondaryButton type="submit" disabled={journal.busy}>Guardar meta</SecondaryButton>
    </form>
  )
}

export default function Hydration({ applyAppearance }: { applyAppearance: ApplyAppearance }) {
  const journal = useJournal()
  const visible = useDisplay(applyAppearance)
  const [type, setType] = useState<EntryOf<'beverage'>['type']>('water')
  const [day, setDay] = useState('')
  const today = localDay(new Date().toISOString())
  const shownDay = day || today

  return (
    <GlassCard className="space-y-4" aria-labelledby="hydration-heading">
      <h2 id="hydration-heading">Hidratación</h2>
      {journal.error && <p role="alert">{journal.error}</p>}
      <div role="status">{journal.notice}</div>
      {journal.data && visible && (() => {
        const all = journal.data.entries.filter(row => row.kind === 'beverage')
        const totals = hydrationTotals(all, shownDay)
        const goal = journal.data.hydrationGoalMl
        const show = visible('hydration')
        return (
          <>
            {show ? (
              <dl className="fast-facts">
                <div><dt>Agua simple</dt><dd>{totals.water} ml</dd></div>
                <div><dt>Total de bebidas</dt><dd>{totals.total} ml</dd></div>
                {goal !== null && <div><dt>Meta elegida</dt><dd>{goal} ml</dd></div>}
                {[...totals.byType].filter(([key]) => key !== 'water').map(([key, volume]) => (
                  <div key={key}><dt>{beverageLabels[key]}</dt><dd>{volume} ml</dd></div>
                ))}
              </dl>
            ) : <p>Cifras de hidratación ocultas. Puedes seguir registrando.</p>}
            <fieldset className="space-y-3" disabled={journal.busy}>
              <label className="profile-field">Bebida para registro rápido
                <select value={type} onChange={event => setType(event.target.value as typeof type)}>
                  {Object.entries(beverageLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
              </label>
              <div className="flex flex-wrap gap-2">
                {presets.map(volume => (
                  <SecondaryButton key={volume} onClick={() => {
                    setDay('')
                    void journal.write(store => store.save({
                      kind: 'beverage', type, volumeMl: volume, at: new Date().toISOString(), notes: null,
                    }, null, true), `Registrado: ${beverageLabels[type]}, ${volume} ml.`)
                  }}>+{volume} ml</SecondaryButton>
                ))}
              </div>
            </fieldset>
            <label className="profile-field">Día consultado
              <input type="date" value={shownDay} max={today} onChange={event => setDay(event.target.value)} />
            </label>
            <EntryList form={beverageForm} journal={journal} rows={totals.rows} addLabel="Otra bebida o cantidad"
              empty="Sin bebidas registradas este día."
              summarize={row => <p className="font-medium">{beverageLabels[row.type]}{show && ` · ${row.volumeMl} ml`}</p>} />
            {show && <Goal journal={journal} />}
          </>
        )
      })()}
    </GlassCard>
  )
}
