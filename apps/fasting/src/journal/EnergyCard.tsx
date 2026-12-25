import { useState } from 'react'
import { GlassCard, PrimaryButton, SecondaryButton } from '../../../../packages/shared-ui/components'
import { averageBalance, energyDays, missingForEstimate, sign, tooLittle, type Body, type Day, type Range } from '../domain/energy/balance'
import { localDay } from '../domain/journal/summary'
import { Section } from './EntryList'
import { dayLabel } from './PeriodTabs'
import type { Journal } from './useJournal'

const kcal = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 })
const range = (value: Range) => `${kcal.format(value.low)} a ${kcal.format(value.high)} kcal`
const describe = (value: Range) => sign(value) === 'deficit' ? `Déficit de ${range(value)}`
  : sign(value) === 'surplus' ? `Superávit de ${range({ low: -value.high, high: -value.low })}`
    : 'No se puede determinar si hubo déficit o superávit'

const WIDTH = 320
const HEIGHT = 180
const PAD = { left: 44, right: 4, top: 16, bottom: 22 }

/** One bar per day from the low to the high end of its balance, around the zero line. */
function BalanceChart({ days }: { days: Day[] }) {
  const [active, setActive] = useState<string | null>(null)
  const found = days.filter(day => day.balance)
  const reach = Math.ceil(Math.max(500, ...found.flatMap(day => [Math.abs(day.balance!.low), Math.abs(day.balance!.high)])) / 500) * 500
  const y = (value: number) => PAD.top + (reach - value) / (2 * reach) * (HEIGHT - PAD.top - PAD.bottom)
  const slot = (WIDTH - PAD.left - PAD.right) / days.length
  const shown = found.find(day => day.date === active) ?? found.at(-1)

  return (
    <figure className="space-y-2">
      <svg className="energy-chart" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="group" aria-label={`Balance de los últimos ${days.length} días`}>
        <text x={PAD.left} y={10}>Déficit ↑</text>
        <text x={PAD.left} y={HEIGHT - 4}>Superávit ↓</text>
        {[reach, 0, -reach].map(value => (
          <g key={value}>
            <line className={value === 0 ? 'zero' : ''} x1={PAD.left} x2={WIDTH - PAD.right} y1={y(value)} y2={y(value)} />
            <text x={PAD.left - 6} y={y(value)} textAnchor="end" dominantBaseline="middle">{kcal.format(Math.abs(value))}</text>
          </g>
        ))}
        {days.map((day, index) => {
          const cx = PAD.left + slot * (index + .5)
          if (!day.balance) return <circle key={day.date} className="empty" cx={cx} cy={y(0)} r="2" />
          const height = Math.max(4, y(day.balance.low) - y(day.balance.high))
          return (
            <g key={day.date} tabIndex={0} role="img" aria-label={`${dayLabel(day.date)}: ${describe(day.balance)}`}
              onPointerEnter={() => setActive(day.date)} onFocus={() => setActive(day.date)} onClick={() => setActive(day.date)}>
              <rect className="hit" x={cx - slot / 2} y={PAD.top} width={slot} height={HEIGHT - PAD.top - PAD.bottom} />
              <rect className={`bar ${sign(day.balance)}${day.date === shown?.date ? ' active' : ''}`}
                x={cx - Math.min(14, slot - 4) / 2} y={y(day.balance.high)} width={Math.min(14, slot - 4)} height={height} rx="4" />
            </g>
          )
        })}
      </svg>
      <ul className="legend">
        <li><span className="swatch deficit" />Déficit</li>
        <li><span className="swatch surplus" />Superávit</li>
        <li><span className="swatch unclear" />Sin determinar</li>
      </ul>
      {shown && <figcaption>{dayLabel(shown.date)}: {describe(shown.balance!)}</figcaption>}
    </figure>
  )
}

/** Days with any record in the last four weeks. A count, not a streak: a missed day takes nothing away. */
function Consistency({ journal, today }: { journal: Journal; today: string }) {
  const days = energyDays(journal.data!.entries, { sex: null, heightCm: null, age: null }, today, 28)
  const noted = new Set(journal.data!.entries.map(row => localDay(row.at)))
  const count = days.filter(day => noted.has(day.date)).length
  return (
    <section className="space-y-2" aria-labelledby="consistency-heading">
      <h3 id="consistency-heading">Tu constancia</h3>
      <p><strong>{count}</strong> de los últimos 28 días con algún registro{count >= 20 ? '. Vas muy bien.' : count >= 8 ? '. Cada día suma.' : '.'}</p>
      <ul className="consistency" aria-label="Últimos 28 días">
        {days.map(day => {
          const state = day.complete ? 'complete' : noted.has(day.date) ? 'noted' : ''
          const label = `${dayLabel(day.date)}: ${day.complete ? 'comidas completas' : state ? 'con registros' : 'sin registros'}`
          return <li key={day.date} className={state} aria-label={label} title={label} />
        })}
      </ul>
    </section>
  )
}

export function EnergyCard({ journal, body, showBalance }: { journal: Journal; body: Body; showBalance: boolean }) {
  const today = localDay(new Date().toISOString())
  const [date, setDate] = useState(today)
  const entries = journal.data!.entries
  const days = energyDays(entries, body, today, 14)
  const chosen = date ? energyDays(entries, body, date, 1)[0] : undefined
  const marks = entries.filter(row => row.kind === 'day' && localDay(row.at) === date)
  const latest = entries.find(row => row.kind === 'weight')
  const needs = missingForEstimate(body, latest?.kind === 'weight' ? latest.value : null)
  const average = averageBalance(energyDays(entries, body, today, 7))
  const balanced = days.filter(day => day.balance).length

  const mark = () => void journal.write(async store => {
    if (marks.length) for (const row of marks) await store.remove({ id: row.id, revision: row.revision })
    else {
      const noon = new Date(`${date}T12:00`)
      await store.save({ kind: 'day', at: new Date(Math.min(noon.getTime(), Date.now())).toISOString(), notes: null }, null, true)
    }
  }, marks.length ? 'Día desmarcado.' : 'Día marcado como completo.')

  return (
    <GlassCard className="space-y-4" aria-labelledby="energy-heading">
      <h2 id="energy-heading">Balance de energía</h2>
      {showBalance && (needs.length > 0 ? (
        <p>Faltan datos para estimar tu gasto: {needs.join(', ')}. La estatura y la edad se anotan en Perfil.</p>
      ) : body.age! < 18 ? <p>La estimación es solo para personas adultas.</p> : (
        <>
          {average ? (
            <div className="hero">
              <p className="text-muted">Promedio de {average.days} días completos de la última semana</p>
              <p className={`hero-figure ${sign(average)}`}>
                {sign(average) === 'unclear' ? 'Sin determinar' : (
                  <>{kcal.format(Math.min(Math.abs(average.low), Math.abs(average.high)))} a {kcal.format(Math.max(Math.abs(average.low), Math.abs(average.high)))} <span>kcal al día de {sign(average) === 'deficit' ? 'déficit' : 'superávit'}</span></>
                )}
              </p>
              {sign(average) === 'unclear' && (
                <p>Está entre {kcal.format(-average.low)} kcal de superávit y {kcal.format(average.high)} de déficit al día.</p>
              )}
            </div>
          ) : <p>Faltan datos para el promedio: llevas {energyDays(entries, body, today, 7).filter(day => day.balance).length} de 3 días completos esta semana.</p>}
          {balanced > 0 && <BalanceChart days={days} />}
          {days.some(day => tooLittle(day, body.sex)) && (
            <p className="caution">Algún día registraste muy poca comida frente a tu gasto. No es una meta: comer con
              regularidad ayuda a sostener el proceso. Si se repite, consulta a un profesional.</p>
          )}
        </>
      ))}
      <div className="space-y-2">
        <label className="profile-field">Día que terminaste de registrar
          <input type="date" value={date} max={today} onChange={event => setDate(event.target.value)} />
        </label>
        {chosen && (
          <p className="text-muted">{chosen.meals === 0 ? 'Sin comidas ese día.'
            : chosen.unknown ? `${chosen.unknown} de ${chosen.meals} comidas sin calorías: complétalas para calcular el balance.`
              : `${chosen.meals} comidas${showBalance ? `: ${range(chosen.intake!)}` : ''}.`}</p>
        )}
        {marks.length ? <SecondaryButton disabled={journal.busy} onClick={mark}>Quitar la marca de ese día</SecondaryButton>
          : <PrimaryButton disabled={journal.busy || !chosen?.meals} onClick={mark}>Registré todas mis comidas</PrimaryButton>}
      </div>
      <Consistency journal={journal} today={today} />
      {showBalance && balanced > 0 && (
        <Section title="Ver en tabla">{() => (
          <ul className="blocks" aria-label="Balance por día">
            {[...days].reverse().filter(day => day.balance).map(day => (
              <li key={day.date}>
                <p className="font-medium">{dayLabel(day.date)}</p>
                <p>Comido {range(day.intake!)}. Gastado {range(day.spend!)}. {describe(day.balance!)}.</p>
              </li>
            ))}
          </ul>
        )}</Section>
      )}
      {showBalance && (
        <Section title="Cómo se calcula">{() => (
          <p className="text-muted">Gasto en reposo por la fórmula de Mifflin-St Jeor con tu peso, estatura, edad y sexo;
            vida diaria por 1,2 a 1,4; más el ejercicio que anotes. Comido es la suma de tus estimaciones. Las bebidas
            solo cuentan si las registras también como comida. Son aproximaciones: el peso a lo largo de semanas dice más
            que un día.</p>
        )}</Section>
      )}
    </GlassCard>
  )
}
