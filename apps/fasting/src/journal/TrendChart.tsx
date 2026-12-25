import { useId, useState } from 'react'
import { formatInstant } from './EntryList'

const number = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 1 })
const WIDTH = 320
const HEIGHT = 160
const PAD = { left: 40, right: 12, top: 12, bottom: 12 }

/** One series over real time. The record list below is its table view. `entries` newest first. */
export function TrendChart({ entries, unit, label, goal = null }: {
  entries: readonly { id: string; at: string; value: number }[]; unit: 'kg' | 'cm'; label: string; goal?: number | null
}) {
  const fill = `fill-${useId().replace(/\W/g, '')}`
  const [active, setActive] = useState<string | null>(null)
  const rows = [...entries].reverse()
  const times = rows.map(row => Date.parse(row.at))
  const values = rows.map(row => row.value)
  // The goal line only shares the scale when it is close enough not to flatten the records.
  const line = goal !== null && Math.abs(goal - values.at(-1)!) <= 15 ? goal : null
  const low = Math.floor(Math.min(...values, ...(line === null ? [] : [line])) - 1)
  const high = Math.ceil(Math.max(...values) + 1)
  const x = (time: number) => PAD.left + (times.at(-1) === times[0] ? .5 : (time - times[0]) / (times.at(-1)! - times[0]))
    * (WIDTH - PAD.left - PAD.right)
  const y = (value: number) => PAD.top + (high - value) / (high - low) * (HEIGHT - PAD.top - PAD.bottom)
  const points = rows.map((row, index) => ({ row, cx: x(times[index]), cy: y(row.value) }))
  const shown = rows.find(row => row.id === active) ?? rows.at(-1)!

  return (
    <figure className="space-y-2">
      <svg className="weight-chart" viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="group" aria-label={label}>
        {[high, (high + low) / 2, low].map(value => (
          <g key={value}>
            <line x1={PAD.left} x2={WIDTH - PAD.right} y1={y(value)} y2={y(value)} />
            <text x={PAD.left - 6} y={y(value)} textAnchor="end" dominantBaseline="middle">{number.format(value)}</text>
          </g>
        ))}
        <defs>
          <linearGradient id={fill} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" className="fill-top" /><stop offset="1" className="fill-bottom" />
          </linearGradient>
        </defs>
        {points.length > 1 && (
          <polygon fill={`url(#${fill})`} points={`${points[0].cx},${y(low)} ${points.map(point => `${point.cx},${point.cy}`).join(' ')} ${points.at(-1)!.cx},${y(low)}`} />
        )}
        {line !== null && (
          <g>
            <line className="goal" x1={PAD.left} x2={WIDTH - PAD.right} y1={y(line)} y2={y(line)} />
            <text x={WIDTH - PAD.right} y={y(line) - 5} textAnchor="end">Objetivo {number.format(line)}</text>
          </g>
        )}
        <polyline points={points.map(point => `${point.cx},${point.cy}`).join(' ')} />
        {points.map(({ row, cx, cy }) => (
          <g key={row.id} tabIndex={0} role="img" aria-label={`${number.format(row.value)} ${unit}, ${formatInstant(row.at)}`}
            onPointerEnter={() => setActive(row.id)} onFocus={() => setActive(row.id)} onClick={() => setActive(row.id)}>
            <circle className="hit" cx={cx} cy={cy} r="14" />
            <circle className="dot" cx={cx} cy={cy} r={row.id === shown.id ? 6 : 4} />
          </g>
        ))}
      </svg>
      <figcaption>{number.format(shown.value)} {unit} · {formatInstant(shown.at)}</figcaption>
    </figure>
  )
}
