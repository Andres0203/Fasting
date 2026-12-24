import { useState } from 'react'
import { GlassCard, PrimaryButton, SecondaryButton } from '../../../../packages/shared-ui/components'
import type { JournalEntry } from '../data/schemas/journal'
import { localDay } from '../domain/journal/summary'
import { windows } from '../domain/learning/digestion'
import { digestionReport, type ReportOptions } from '../domain/report/digestion-report'
import { textPdf, type Block } from '../domain/report/pdf'
import { useKitchen } from '../kitchen/useKitchen'
import { Section } from './EntryList'
import { shareFile } from './share-file'

function ReportForm({ entries }: { entries: readonly JournalEntry[] }) {
  const kitchen = useKitchen()
  const [days, setDays] = useState<ReportOptions['days']>(30)
  const [reason, setReason] = useState('')
  const [detail, setDetail] = useState(true)
  // Prepared first and saved with a second tap: iOS only shares right after a tap.
  const [report, setReport] = useState<{ blocks: Block[]; file: File } | null>(null)
  if (!kitchen.records) return kitchen.error ? <p role="alert">{kitchen.error}</p> : <p>Abriendo…</p>
  const records = kitchen.records
  const changed = () => setReport(null)

  function prepare() {
    const today = localDay(new Date().toISOString())
    const hours = windows.find(value => String(value) === localStorage.getItem('ritmo-symptom-window')) ?? 6
    const blocks = digestionReport(entries, records, { today, days, hours, reason, detail })
    setReport({ blocks, file: new File([textPdf(blocks)], `ritmo-digestion-${today}.pdf`, { type: 'application/pdf' }) })
  }

  return (
    <div className="space-y-3">
      <label className="profile-field">Periodo
        <select value={days} onChange={event => { setDays(event.target.value === '90' ? 90 : 30); changed() }}>
          <option value={30}>Últimos 30 días</option>
          <option value={90}>Últimos 90 días</option>
        </select>
      </label>
      <label className="profile-field">Motivo de consulta (opcional)
        <textarea maxLength={600} value={reason} onChange={event => { setReason(event.target.value); changed() }} />
      </label>
      <label className="choice">
        <input type="checkbox" checked={detail} onChange={() => { setDetail(!detail); changed() }} />
        Incluir cada anotación con sus comidas y notas
      </label>
      <SecondaryButton onClick={prepare}>Preparar informe</SecondaryButton>
      {report && (
        <>
          <PrimaryButton onClick={() => shareFile(report.file)}>Guardar o compartir PDF</PrimaryButton>
          <p className="text-muted">Contiene datos de salud. Revísalo antes de enviarlo; se crea en tu teléfono y solo sale si lo compartes.</p>
          <section className="report space-y-1" aria-label="Vista previa del informe">
            {report.blocks.map((block, index) => block.style === 'title' || block.style === 'heading'
              ? <h3 key={index}>{block.text}</h3>
              : <p key={index} className={block.style === 'item' ? 'report-item' : ''}>{block.text}</p>)}
          </section>
        </>
      )}
    </div>
  )
}

export function Report({ entries }: { entries: readonly JournalEntry[] }) {
  return (
    <GlassCard className="space-y-3" aria-labelledby="report-heading">
      <h2 id="report-heading">Informe para tu médico</h2>
      <Section title="Crear informe de digestión">{() => <ReportForm entries={entries} />}</Section>
    </GlassCard>
  )
}
