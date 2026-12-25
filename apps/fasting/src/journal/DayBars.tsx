import { useState } from 'react'
import { dayLabel } from './PeriodTabs'

const WIDTH = 320
const HEIGHT = 130
const PAD = { left: 34, right: 4, top: 10, bottom: 20 }

export type DayBar = { date: string; value: number | null; text: string }

/** One bar per day, oldest first, with an optional reference line. Days without a record stay empty. */
export function DayBars({ days, target = null, targetText = '', tick, label, tone }: {
  days: readonly DayBar[]; target?: number | null; targetText?: string
  tick: (value: number) => string; label: string; tone: 'water' | 'fast'
}) {
  const [active, setActive] = useState<string | null>(null)
  const found = days.filter(day => day.value !== null)
  const high = Math.max(1, target ?? 0, ...found.map(day => day.value!)) * 1.1
  const y = (value: number) => PAD.top + (1 - value / high) * (HEIGHT - PAD.top - PAD.bottom)
  const slot = (WIDTH - PAD.left - PAD.right) / days.length
  const width = Math.min(22, slot - 4)
  const shown = found.find(day => day.date === active) ?? found.at(-1)

  return (
    <figure className="space-y-2">
      <svg className={`day-bars ${tone}`} viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="group" aria-label={label}>
        <line x1={PAD.left} x2={WIDTH - PAD.right} y1={y(0)} y2={y(0)} />
        {target !== null && (
          <g>
            <line className="target" x1={PAD.left} x2={WIDTH - PAD.right} y1={y(target)} y2={y(target)} />
            <text x={PAD.left - 5} y={y(target)} textAnchor="end" dominantBaseline="middle">{tick(target)}</text>
          </g>
        )}
        {days.map((day, index) => {
          const cx = PAD.left + slot * (index + .5)
          return (
            <g key={day.date}>
              {(index % Math.ceil(days.length / 7) === 0 || index === days.length - 1) && (
                <text x={cx} y={HEIGHT - 6} textAnchor="middle">{Number(day.date.slice(8))}</text>
              )}
              {day.value !== null && (
                <g tabIndex={0} role="img" aria-label={`${dayLabel(day.date)}: ${day.text}`}
                  onPointerEnter={() => setActive(day.date)} onFocus={() => setActive(day.date)} onClick={() => setActive(day.date)}>
                  <rect className="hit" x={cx - slot / 2} y={PAD.top} width={slot} height={HEIGHT - PAD.top - PAD.bottom} />
                  <path className={day.date === shown?.date ? 'bar active' : 'bar'} d={bar(cx - width / 2, y(day.value), width, y(0))} />
                </g>
              )}
            </g>
          )
        })}
      </svg>
      {shown && <figcaption>{dayLabel(shown.date)}: {shown.text}{target !== null && ` · ${targetText}`}</figcaption>}
    </figure>
  )
}

/** Rounded at the top, flat on the baseline. */
function bar(x: number, top: number, width: number, base: number) {
  const r = Math.min(4, width / 2, base - top)
  return `M${x} ${base}V${top + r}Q${x} ${top} ${x + r} ${top}H${x + width - r}Q${x + width} ${top} ${x + width} ${top + r}V${base}Z`
}
