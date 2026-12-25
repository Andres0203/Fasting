import { useEffect, useState } from 'react'
import { GlassCard, SecondaryButton } from '../../../../packages/shared-ui/components'
import type { EntryOf } from '../data/schemas/journal'
import { hourlyCautionMl, hydrationTotals, lastHourMl, localDay, recommendedGoalMl, lastDays } from '../domain/journal/summary'
import { EntryList, Section } from './EntryList'
import { beverageForm, beverageLabels } from './forms'
import { DayBars } from './DayBars'
import { useDisplay, type ApplyAppearance } from './useDisplay'
import { useJournal, type Journal } from './useJournal'

const presets = [150, 250, 330, 500]
const ml = new Intl.NumberFormat('es-CO', { useGrouping: 'always' })

/**
 * A glass that fills with the day's beverages and stops at full: more is never encouraged.
 * It overflows only as a caution about drinking too fast.
 */
function Glass({ total, goal, spilling }: { total: number; goal: number; spilling: boolean }) {
  const ratio = Math.min(1, total / goal)
  const percent = Math.floor(ratio * 100)
  const level = spilling ? 1 : ratio
  return (
    <svg className={spilling ? 'water-glass spilling' : 'water-glass'} viewBox="0 0 80 110" role="progressbar" aria-label="Avance de la meta de hidratación"
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} aria-valuetext={`${percent} por ciento`}>
      <clipPath id="glass-inside"><path d="M8 6 H72 L64 100 Q63.5 104 59 104 H21 Q16.5 104 16 100 Z" /></clipPath>
      <g clipPath="url(#glass-inside)">
        {/* 104 is the bottom of the glass and 98 its usable height. */}
        <g className="level" style={{ transform: `translateY(${level === 0 ? 120 : 104 - 98 * level}px)` }}>
          <path className="water wave" d="M0 0 q10 -5 20 0 t20 0 t20 0 t20 0 t20 0 t20 0 V120 H0 Z" />
        </g>
      </g>
      <path className="rim" d="M8 6 H72 L64 100 Q63.5 104 59 104 H21 Q16.5 104 16 100 Z" />
      {spilling && (
        <g className="water" aria-hidden="true">
          <path d="M8 4 Q1 6 2 22 Q3 34 6 30 Q8 24 8 12 Z" />
          <path d="M72 4 Q79 6 78 28 Q77 44 74 39 Q72 30 72 12 Z" />
          <circle className="drop" cx="4" cy="44" r="2.5" />
          <circle className="drop late" cx="76" cy="56" r="2.5" />
          <ellipse cx="40" cy="108" rx="36" ry="2" />
        </g>
      )}
    </svg>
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
  // The caution fades with time, so the card is redrawn now and then.
  const [, setTick] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => setTick(tick => tick + 1), 30_000)
    return () => clearInterval(timer)
  }, [])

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
        const recent = lastHourMl(all, Date.now())
        const spilling = recent >= hourlyCautionMl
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
                {goal !== null && <Glass total={totals.total} goal={goal} spilling={spilling} />}
                <div>
                  <p className="hydration-total">{ml.format(totals.total)} ml</p>
                  <p>{goal === null ? 'en bebidas hoy'
                    : totals.total >= goal ? `Meta de ${ml.format(goal)} ml alcanzada`
                      : `de ${ml.format(goal)} ml hoy`}</p>
                  <p>Agua simple: {ml.format(totals.water)} ml</p>
                </div>
              </div>
            ) : <p>Cifras de hidratación ocultas. Puedes seguir registrando.</p>}
            {spilling && (
              <p className="caution" role="alert">
                Vas muy rápido{show && `: ${ml.format(recent)} ml en la última hora`}. Haz una pausa: los riñones
                eliminan cerca de 800 a 1.000 ml por hora. Si sientes dolor de cabeza, náuseas o confusión, busca
                atención médica.
              </p>
            )}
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
            {show && (
              <Section title="Gráfico de la semana">{() => (
                <DayBars tone="water" label="Líquidos de los últimos 7 días" target={goal}
                  targetText={`meta ${ml.format(goal ?? 0)} ml`} tick={value => `${ml.format(value / 1000)} L`}
                  days={lastDays(today, 7).reverse().map(date => {
                    const found = hydrationTotals(all, date)
                    return { date, value: found.rows.length ? found.total : null, text: `${ml.format(found.total)} ml` }
                  })} />
              )}</Section>
            )}
            {show && <Section title="Meta diaria">{() => <Goal journal={journal} recommended={recommended} />}</Section>}
          </>
        )
      })()}
    </GlassCard>
  )
}
