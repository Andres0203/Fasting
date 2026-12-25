import { useState } from 'react'
import { GlassCard, PrimaryButton, SecondaryButton } from '../../../../packages/shared-ui/components'
import { averageBalance, energyDays, missingForEstimate, sign, tooLittle, type Body, type Day, type Range } from '../domain/energy/balance'
import { lastDays, localDay } from '../domain/journal/summary'
import { Section } from './EntryList'
import { dayLabel } from './PeriodTabs'
import type { Journal } from './useJournal'

const kcal = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 })
const range = (value: Range) => `${kcal.format(value.low)} a ${kcal.format(value.high)} kcal`
const describe = (value: Range) => sign(value) === 'deficit' ? `Déficit de ${range(value)}`
  : sign(value) === 'surplus' ? `Superávit de ${range({ low: -value.high, high: -value.low })}`
    : 'No se puede determinar si hubo déficit o superávit'

const WIDTH = 320
const HEIGHT = 200
const PAD = { left: 40, right: 4, top: 30, bottom: 30 }

const middle = (value: Range) => (value.low + value.high) / 2

/** One hump from the line to `peak` and back, so the days read as one wave. */
const wave = (from: number, width: number, zero: number, peak: number) => {
  const at = (share: number) => from + width * share
  return `M${at(0)} ${zero}C${at(.22)} ${zero} ${at(.22)} ${peak} ${at(.5)} ${peak}S${at(.78)} ${zero} ${at(1)} ${zero}Z`
}

/**
 * Each day as a wave from the maintenance line: up is a deficit, down a surplus, as tall as the middle
 * of its range. Only days marked as complete draw one, so a half-recorded day never looks like a deficit.
 */
function WaveChart({ days }: { days: Day[] }) {
  const [active, setActive] = useState<string | null>(null)
  const found = days.filter(day => day.balance)
  const reach = Math.ceil(Math.max(500, ...found.map(day => Math.abs(middle(day.balance!)))) / 500) * 500
  const y = (value: number) => PAD.top + (reach - value) / (2 * reach) * (HEIGHT - PAD.top - PAD.bottom)
  const slot = (WIDTH - PAD.left - PAD.right) / days.length
  const shown = found.find(day => day.date === active) ?? found.at(-1)
  const spend = shown?.spend ?? days.findLast(day => day.spend)?.spend
  const short = (date: string) => `${Number(date.slice(8))}/${Number(date.slice(5, 7))}`

  return (
    <figure className="space-y-2">
      <svg className="energy-chart" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="group" aria-label={`Balance de los últimos ${days.length} días`}>
        <text x={PAD.left} y={10}>Déficit ↑</text>
        <text x={PAD.left} y={HEIGHT - 16}>Superávit ↓</text>
        {[reach, -reach].map(value => (
          <g key={value}>
            <line x1={PAD.left} x2={WIDTH - PAD.right} y1={y(value)} y2={y(value)} />
            <text x={PAD.left - 6} y={y(value)} textAnchor="end" dominantBaseline="middle">{kcal.format(Math.abs(value))}</text>
          </g>
        ))}
        {days.map((day, index) => {
          const from = PAD.left + slot * index
          if (!day.balance) return <circle key={day.date} className="empty" cx={from + slot / 2} cy={y(0)} r="2.5" />
          return (
            <g key={day.date} tabIndex={0} role="img" aria-label={`${dayLabel(day.date)}: ${describe(day.balance)}`}
              onPointerEnter={() => setActive(day.date)} onFocus={() => setActive(day.date)} onClick={() => setActive(day.date)}>
              <rect className="hit" x={from} y={PAD.top} width={slot} height={HEIGHT - PAD.top - PAD.bottom} />
              <path className={`wave ${sign(day.balance)}${day.date === shown?.date ? ' active' : ''}`}
                d={wave(from, slot, y(0), y(middle(day.balance)))} />
            </g>
          )
        })}
        <line className="zero" x1={PAD.left} x2={WIDTH - PAD.right} y1={y(0)} y2={y(0)} />
        <text x={PAD.left - 6} y={y(0)} textAnchor="end" dominantBaseline="middle">0</text>
        <text x={PAD.left} y={HEIGHT - 2}>{short(days[0].date)}</text>
        <text x={WIDTH - PAD.right} y={HEIGHT - 2} textAnchor="end">{short(days.at(-1)!.date)}</text>
      </svg>
      <ul className="legend">
        <li><span className="swatch line" />Tu mantenimiento{spend && `: unas ${kcal.format(Math.round(middle(spend) / 10) * 10)} kcal`}</li>
        <li><span className="swatch deficit" />Déficit</li>
        <li><span className="swatch surplus" />Superávit</li>
        <li><span className="swatch unclear" />Sin determinar</li>
      </ul>
      {shown ? <figcaption>{dayLabel(shown.date)}: {describe(shown.balance!)}</figcaption>
        : <figcaption>Las ondas aparecen en los días que marques como completos.</figcaption>}
    </figure>
  )
}

/** Days with any record in the last four weeks. A count, not a streak: a missed day takes nothing away. */
function Consistency({ journal, today }: { journal: Journal; today: string }) {
  const last = new Set(lastDays(today, 28))
  const count = new Set(journal.data!.entries.map(row => localDay(row.at)).filter(day => last.has(day))).size
  return <p><strong>{count}</strong> de los últimos 28 días con algún registro{count >= 20 ? '. Vas muy bien.' : count >= 8 ? '. Cada día suma.' : '.'}</p>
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
          <WaveChart days={days} />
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
