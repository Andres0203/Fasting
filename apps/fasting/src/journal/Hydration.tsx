import { useState, type ReactNode } from 'react'
import { GlassCard, SecondaryButton } from '../../../../packages/shared-ui/components'
import type { EntryOf } from '../data/schemas/journal'
import { hydrationTotals, localDay, recommendedGoalMl } from '../domain/journal/summary'
import { EntryList } from './EntryList'
import { beverageForm, beverageLabels } from './forms'
import { useDisplay, type ApplyAppearance } from './useDisplay'
import { useJournal, type Journal } from './useJournal'

const presets = [150, 250, 330, 500]
const ml = new Intl.NumberFormat('es-CO', { useGrouping: 'always' })

/** A glass that fills with the day's beverages. It stops at full: more is never encouraged. */
function Glass({ total, goal }: { total: number; goal: number }) {
  const ratio = Math.min(1, total / goal)
  const percent = Math.floor(ratio * 100)
  return (
    <svg className="water-glass" viewBox="0 0 80 110" role="progressbar" aria-label="Avance de la meta de hidratación"
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-valuetext={`${percent} por ciento`}>
      <clipPath id="glass-inside"><path d="M8 6 H72 L64 100 Q63.5 104 59 104 H21 Q16.5 104 16 100 Z" /></clipPath>
      <g clipPath="url(#glass-inside)">
        {/* 104 is the bottom of the glass and 98 its usable height. */}
        <g className="level" style={{ transform: `translateY(${ratio === 0 ? 120 : 104 - 98 * ratio}px)` }}>
          <path className="water wave" d="M0 0 q10 -5 20 0 t20 0 t20 0 t20 0 t20 0 t20 0 V120 H0 Z" />
        </g>
      </g>
      <path className="outline" d="M8 6 H72 L64 100 Q63.5 104 59 104 H21 Q16.5 104 16 100 Z" />
    </svg>
  )
}

/** A closed section whose content only exists while it is open. */
function Section({ title, children }: { title: string; children: () => ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <details className="disclosure" onToggle={event => setOpen(event.currentTarget.open)}>
      <summary><span>{title}</span></summary>
      {open && <div className="space-y-3">{children()}</div>}
    </details>
  )
}

function Goal({ journal, recommended }: { journal: Journal; recommended: number }) {
  const saved = journal.data!.hydrationGoalMl
  const [value, setValue] = useState(String(saved === undefined ? recommended : saved ?? ''))
  return (
    <form className="space-y-3" noValidate aria-label="Meta de líquidos" onSubmit={event => {
      event.preventDefault()
      const goal = value.trim() ? Number(value) : null
      void journal.write(store => store.setHydrationGoal(goal), goal === null ? 'Meta desactivada.' : 'Meta guardada.')
    }}>
      <p>Referencia: {ml.format(recommended)} ml en bebidas al día, a partir de la ingesta de agua que propone la EFSA
        (la comida aporta el resto). Es orientativa; el calor, la actividad o tu salud pueden cambiarla.</p>
      <label className="profile-field">Meta diaria en ml (vacía para desactivar)
        <input type="number" inputMode="numeric" value={value} onChange={event => setValue(event.target.value)} />
      </label>
      <div className="flex flex-wrap gap-2">
        <SecondaryButton type="submit" disabled={journal.busy}>Guardar meta</SecondaryButton>
        <SecondaryButton disabled={journal.busy || saved === undefined} onClick={() => {
          setValue(String(recommended))
          void journal.write(store => store.useRecommendedGoal(), 'Se usa la referencia.')
        }}>Usar la referencia</SecondaryButton>
      </div>
    </form>
  )
}

export default function Hydration({ applyAppearance }: { applyAppearance: ApplyAppearance }) {
  const journal = useJournal()
  const display = useDisplay(applyAppearance)
  const [type, setType] = useState<EntryOf<'beverage'>['type']>('water')
  const [day, setDay] = useState('')
  const today = localDay(new Date().toISOString())

  return (
    <GlassCard className="space-y-3" aria-labelledby="hydration-heading">
      <h2 id="hydration-heading">Hidratación</h2>
      {journal.error && <p role="alert">{journal.error}</p>}
      {journal.data && display && (() => {
        const all = journal.data.entries.filter(row => row.kind === 'beverage')
        const totals = hydrationTotals(all, today)
        const show = display.visible('hydration')
        const recommended = recommendedGoalMl(display.sex)
        const goal = journal.data.hydrationGoalMl === undefined ? recommended : journal.data.hydrationGoalMl
        const group = {
          key: (row: EntryOf<'beverage'>) => row.type,
          summarize: (rows: EntryOf<'beverage'>[]) => (
            <>
              <span>{beverageLabels[rows[0].type]} × {rows.length}</span>
              {show && <span>{ml.format(rows.reduce((sum, row) => sum + row.volumeMl, 0))} ml</span>}
            </>
          ),
        }
        return (
          <>
            {show ? (
              <div className="hydration-meter">
                {goal !== null && <Glass total={totals.total} goal={goal} />}
                <div>
                  <p className="hydration-total">{ml.format(totals.total)} ml</p>
                  <p>{goal === null ? 'en bebidas hoy'
                    : totals.total >= goal ? `Meta de ${ml.format(goal)} ml alcanzada`
                      : `de ${ml.format(goal)} ml hoy`}</p>
                  <p className="text-muted">Agua simple: {ml.format(totals.water)} ml</p>
                </div>
              </div>
            ) : <p>Cifras de hidratación ocultas. Puedes seguir registrando.</p>}
            <fieldset className="space-y-2" disabled={journal.busy}>
              <label className="profile-field">Bebida para registro rápido
                <select value={type} onChange={event => setType(event.target.value as typeof type)}>
                  {Object.entries(beverageLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
                </select>
              </label>
              <div className="quick-add">
                {presets.map(volume => (
                  <SecondaryButton key={volume} aria-label={`+${volume} ml`} onClick={() => {
                    void journal.write(store => store.save({
                      kind: 'beverage', type, volumeMl: volume, at: new Date().toISOString(), notes: null,
                    }, null, true), `Registrado: ${beverageLabels[type]}, ${volume} ml.`)
                  }}>+{volume}</SecondaryButton>
                ))}
              </div>
            </fieldset>
            <div role="status">{journal.notice}</div>
            <EntryList form={beverageForm} journal={journal} rows={totals.rows} group={group}
              addLabel="Otra bebida o cantidad" empty="Sin bebidas registradas hoy."
              summarize={row => <p className="font-medium">{beverageLabels[row.type]}{show && ` · ${ml.format(row.volumeMl)} ml`}</p>}>
              {list => (
                <Section title="Buscar un día">{() => {
                  const found = hydrationTotals(all, day)
                  return (
                    <>
                      <label className="profile-field">Día
                        <input type="date" value={day} max={today} onChange={event => setDay(event.target.value)} />
                      </label>
                      {day !== '' && (
                        <>
                          {show && <p>Total: {ml.format(found.total)} ml · agua simple: {ml.format(found.water)} ml</p>}
                          {list(found.rows, 'Sin bebidas registradas ese día.')}
                        </>
                      )}
                    </>
                  )
                }}</Section>
              )}
            </EntryList>
            {show && <Section title="Meta diaria">{() => <Goal journal={journal} recommended={recommended} />}</Section>}
          </>
        )
      })()}
    </GlassCard>
  )
}
