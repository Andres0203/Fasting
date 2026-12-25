// @vitest-environment node
import { expect, it } from 'vitest'
import type { JournalEntry } from '../apps/fasting/src/data/schemas/journal'
import { digestionReport } from '../apps/fasting/src/domain/report/digestion-report'
import { textPdf, wrap } from '../apps/fasting/src/domain/report/pdf'

const at = (day: number, hour: number) => new Date(2026, 2, day, hour).toISOString()
const base = (instant: string) => ({ id: crypto.randomUUID(), revision: 1, createdAt: instant, updatedAt: instant, at: instant, notes: null })
const meal: JournalEntry = { ...base(at(28, 13)), kind: 'meal', type: 'lunch', description: 'Fríjoles', portion: null, kcalMin: null, kcalMax: null, items: [] }
const note = (day: number, symptom: 'bloating' | 'none', intensity: number | null): JournalEntry => ({ ...base(at(day, 15)), kind: 'digestion',
  symptoms: [symptom], intensity, durationMinutes: null, bristol: null, mealId: null })
const options = { today: '2026-03-30', days: 30 as const, hours: 6 as const, reason: ' Distensión (hace 2 meses) ', detail: true }
const text = (entries: JournalEntry[], changes = {}) => digestionReport(entries, [], { ...options, ...changes }).map(row => row.text)

it('cuenta desde el primer registro, dice lo que falta y muestra la comida previa', () => {
  const lines = text([meal, note(28, 'bloating', 6), note(29, 'none', null)])
  expect(lines).toContain('Periodo: 28/03/2026 a 30/03/2026 (3 días). Generado el 30/03/2026.')
  expect(lines).toContain('Días con anotación de digestión: 2 de 3 (sin anotación: 1).')
  expect(lines).toContain('Inflamación o distensión: 1 anotaciones en 1 días; intensidad media 6 de 10, máxima 6.')
  expect(lines).toContain('Comida 13:00: Fríjoles')
  expect(lines.join(' ')).toContain('Datos insuficientes: 1 comidas evaluadas')
  expect(text([meal, note(28, 'bloating', 6)], { detail: false })).not.toContain('Comida 13:00: Fríjoles')
})

it('sin anotaciones lo dice y no inventa nada', () => {
  expect(text([meal])).toEqual(['Registro de digestión', 'Sin registros de digestión en los últimos 30 días.'])
})

it('escribe un PDF válido: tildes, paréntesis, varias páginas y posiciones correctas', () => {
  const blocks = [{ style: 'title' as const, text: 'Digestión (ñandú) \\ 😀' },
    ...Array.from({ length: 200 }, (_, index) => ({ style: 'text' as const, text: `Línea ${index} ${'palabra '.repeat(20)}` }))]
  const file = Buffer.from(textPdf(blocks)).toString('latin1')
  expect(file.startsWith('%PDF-1.4')).toBe(true)
  expect(file).toContain('(Digestión \\(ñandú\\) \\\\ ?)')
  expect(Number(/\/Count (\d+)/.exec(file)![1])).toBeGreaterThan(3)
  const start = Number(/startxref\n(\d+)/.exec(file)![1])
  expect(file.slice(start, start + 4)).toBe('xref')
  const offsets = [...file.matchAll(/^(\d{10}) 00000 n /gm)].map(row => Number(row[1]))
  offsets.forEach((offset, index) => expect(file.slice(offset).startsWith(`${index + 1} 0 obj`)).toBe(true))
  expect(wrap('a'.repeat(25), 10)).toEqual(['aaaaaaaaaa', 'aaaaaaaaaa', 'aaaaa'])
})
