import { symptomLabels, symptomTypes, type EntryOf, type JournalEntry } from '../../data/schemas/journal'
import type { KitchenOf, KitchenRecord } from '../../data/schemas/kitchen'
import { lastDays, localDay, minutesLabel } from '../journal/summary'
import { learns } from '../learning/areas'
import { digestionMemory } from '../learning/digestion'
import { avoided } from '../learning/restrictions'
import type { Block } from './pdf'

export type ReportOptions = { today: string; days: 30 | 90; hours: 3 | 6 | 12 | 24; reason: string; detail: boolean }

const date = (day: string) => `${day.slice(8)}/${day.slice(5, 7)}/${day.slice(0, 4)}`
const clock = (instant: string) => new Date(instant).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const one = (value: number) => new Intl.NumberFormat('es-CO', { maximumFractionDigits: 1 }).format(value)
const mean = (values: readonly number[]) => values.reduce((sum, value) => sum + value, 0) / values.length
const span = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 60_000
const monday = (day: string) => {
  const value = new Date(`${day}T12:00:00Z`)
  value.setUTCDate(value.getUTCDate() - (value.getUTCDay() + 6) % 7)
  return value.toISOString().slice(0, 10)
}

/** What the person noted about digestion, counted. It describes; it does not diagnose. */
export function digestionReport(entries: readonly JournalEntry[], records: readonly KitchenRecord[], options: ReportOptions): Block[] {
  const { today, days, hours, reason, detail } = options
  const period = new Set(lastDays(today, days))
  const rows = entries.filter(row => period.has(localDay(row.at)) && (row.kind === 'meal' || row.kind === 'digestion' || row.kind === 'sleep' || row.kind === 'mood'))
  const meals = rows.filter((row): row is EntryOf<'meal'> => row.kind === 'meal')
  const notes = rows.filter((row): row is EntryOf<'digestion'> => row.kind === 'digestion').sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
  const blocks: Block[] = []
  const add = (style: Block['style'], text: string) => { blocks.push({ style, text }) }
  add('title', 'Registro de digestión')
  if (!notes.length) {
    add('text', `Sin registros de digestión en los últimos ${days} días.`)
    return blocks
  }
  // Counting starts at the first record, so days before using the app are not shown as missing.
  const first = [...meals, ...notes].map(row => localDay(row.at)).sort()[0]!
  const covered = lastDays(today, days).filter(day => day >= first)
  const noted = new Set(notes.map(row => localDay(row.at)))
  const symptomatic = notes.filter(row => row.symptoms.some(key => key !== 'none'))
  const badDays = new Set(symptomatic.map(row => localDay(row.at)))

  add('text', `Periodo: ${date(first)} a ${date(today)} (${covered.length} días). Generado el ${date(today)}.`)
  add('text', 'Anotado por el propio paciente en una app personal. No es un diagnóstico. Que una comida y un síntoma coincidan no indica que la comida lo causara. Un día sin registro no significa un día sin molestias.')
  if (reason.trim()) {
    add('heading', 'Motivo de consulta')
    add('text', reason.trim())
  }

  add('heading', 'Resumen')
  add('item', `Días con anotación de digestión: ${noted.size} de ${covered.length} (sin anotación: ${covered.length - noted.size}).`)
  add('item', `Días con alguna molestia: ${badDays.size}. Días anotados solo sin molestias o deposición: ${noted.size - badDays.size}.`)
  add('item', `Comidas registradas: ${meals.length}.`)

  add('heading', 'Síntomas')
  const counted = symptomTypes.filter(key => key !== 'none').map(key => ({ key, rows: notes.filter(row => row.symptoms.includes(key)) }))
    .filter(row => row.rows.length).sort((a, b) => b.rows.length - a.rows.length)
  if (!counted.length) add('text', 'No se anotó ningún síntoma.')
  for (const { key, rows: found } of counted) {
    // Intensity and duration belong to the whole note, which may name several symptoms.
    const intensity = found.flatMap(row => row.intensity === null ? [] : [row.intensity])
    const lasted = found.flatMap(row => row.durationMinutes === null ? [] : [row.durationMinutes])
    add('item', [`${symptomLabels[key]}: ${found.length} anotaciones en ${new Set(found.map(row => localDay(row.at))).size} días`,
      intensity.length && `intensidad media ${one(mean(intensity))} de 10, máxima ${Math.max(...intensity)}`,
      lasted.length && `duración media ${minutesLabel(mean(lasted))}`].filter(Boolean).join('; ') + '.')
  }
  const bristol = [1, 2, 3, 4, 5, 6, 7].map(type => [type, notes.filter(row => row.bristol === type).length] as const).filter(([, count]) => count)
  if (bristol.length) add('text', `Deposiciones (escala de Bristol): ${bristol.map(([type, count]) => `tipo ${type}: ${count}`).join(', ')}.`)

  add('heading', 'Por semana')
  for (const week of [...new Set(covered.map(monday))]) {
    const inWeek = (row: EntryOf<'digestion'>) => monday(localDay(row.at)) === week
    const intensity = symptomatic.filter(inWeek).flatMap(row => row.intensity === null ? [] : [row.intensity])
    add('item', `Semana del ${date(week)}: ${new Set(notes.filter(inWeek).map(row => localDay(row.at))).size} días anotados, ${new Set(symptomatic.filter(inWeek).map(row => localDay(row.at))).size} con molestias${intensity.length ? `, intensidad media ${one(mean(intensity))}` : ''}.`)
  }

  const tastes = records.find((row): row is KitchenOf<'tastes'> => row.kind === 'tastes')
  const declared = [['Alergias o intolerancias declaradas', tastes?.allergies], ['Alimentos que no come', tastes?.excluded],
    ['Evita desde que usa la app', avoided(records).join(', ')]].filter(([, value]) => value)
  if (declared.length) {
    add('heading', 'Declarado')
    for (const [label, value] of declared) add('item', `${label}: ${value}.`)
  }

  if (learns(records, 'digestion')) {
    add('heading', `Alimentos que coincidieron con molestias (hasta ${hours} h después)`)
    const memory = digestionMemory(rows, records, today, hours)
    const found = memory.foods.filter(food => food.level === 'recurrent' || food.level === 'possible')
    if (!memory.ready) add('text', `Datos insuficientes: ${memory.evaluated} comidas evaluadas en el periodo.`)
    else if (!found.length) add('text', `Ningún alimento destaca (${memory.evaluated} comidas evaluadas).`)
    else {
      add('text', 'Conteo simple en días; no controla cantidades, preparación ni otros factores.')
      for (const food of found) {
        add('item', `${food.names.join(' + ')}: molestias en ${food.bad} de ${food.days} días en que lo comió; sin él, en ${food.otherBad} de ${food.otherDays}.`)
      }
    }
  }

  if (detail) {
    add('heading', 'Detalle')
    const slept = new Map(rows.flatMap(row => row.kind === 'sleep' ? [[localDay(row.at), span(row.bedAt, row.at)] as const] : []))
    const stressed = new Set(rows.flatMap(row => row.kind === 'mood' && row.triggers.includes('stress') ? [localDay(row.at)] : []))
    for (const note of notes) {
      const day = localDay(note.at)
      const before = meals.filter(meal => {
        const after = Date.parse(note.at) - Date.parse(meal.at)
        return note.mealId === meal.id || (after >= 0 && after <= hours * 3_600_000)
      }).sort((a, b) => Date.parse(a.at) - Date.parse(b.at))
      add('text', [`${date(day)} ${clock(note.at)}`, note.symptoms.map(key => symptomLabels[key]).join(', ') || 'Deposición',
        note.intensity !== null && `intensidad ${note.intensity}/10`,
        note.durationMinutes !== null && `duración ${minutesLabel(note.durationMinutes)}`,
        note.bristol !== null && `Bristol ${note.bristol}`].filter(Boolean).join(' · '))
      for (const meal of before) {
        const items = meal.items.map(item => item.name).join(', ')
        add('item', `Comida ${clock(meal.at)}: ${meal.description}${meal.portion ? ` (${meal.portion})` : ''}${items ? `. Ingredientes estimados: ${items}` : ''}`)
      }
      const context = [slept.has(day) && `sueño de la noche anterior ${minutesLabel(slept.get(day)!)}`, stressed.has(day) && 'estrés anotado ese día'].filter(Boolean)
      if (context.length) add('item', `Contexto: ${context.join(', ')}.`)
      if (note.notes) add('item', `Nota: ${note.notes}`)
    }
  }
  return blocks
}
