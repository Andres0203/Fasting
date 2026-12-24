import { useEffect, useState } from 'react'
import { GlassCard } from '../../../../packages/shared-ui/components'
import type { FastSession } from '../data/schemas/fast-session'
import type { JournalEntry } from '../data/schemas/journal'
import { openFastingPreview } from '../domain/fasting/preview'
import { missing, routineDays, routines, type RoutineId } from '../domain/learning/routines'
import { useKitchen } from '../kitchen/useKitchen'
import { Section } from './EntryList'
import { localDay } from '../domain/journal/summary'

function useFasts() {
  const [fasts, setFasts] = useState<FastSession[] | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let live = true
    void openFastingPreview().then(async store => {
      try {
        const { history } = await store.read()
        if (live) setFasts(history)
      } finally {
        store.close()
      }
    }).catch(() => { if (live) setFailed(true) })
    return () => { live = false }
  }, [])
  return { fasts, failed }
}

/** Habits seen in the records. They describe what happened; they are not a plan to follow. */
export function Routines({ entries, visible }: { entries: readonly JournalEntry[]; visible: (key: 'hydration' | 'sleep') => boolean }) {
  const { fasts, failed } = useFasts()
  const kitchen = useKitchen()
  if (failed) return <GlassCard><p role="alert">No se pudo leer el historial de ayunos.</p></GlassCard>
  if (!fasts || !kitchen.records) return null
  const enabled = kitchen.records.find(row => row.kind === 'learning')?.enabled ?? true
  const hidden: Partial<Record<RoutineId, boolean>> = { drinks: !visible('hydration'), sleep: !visible('sleep') }
  const list = routines(entries, fasts, localDay(new Date().toISOString())).filter(row => !hidden[row.id])
  const ready = list.filter(row => row.lines.length)
  const waiting = list.filter(row => !row.lines.length)
  return (
    <GlassCard className="space-y-3" aria-labelledby="routines-heading">
      <h2 id="routines-heading">Tus rutinas</h2>
      {!enabled ? <p>El aprendizaje está apagado. Se enciende en Comidas → Gustos.</p> : (
        <>
          <p className="text-muted">Lo que muestran tus últimas {routineDays / 7} semanas, sin contar hoy. Describe lo
            que pasó; no es algo que tengas que cumplir.</p>
          {ready.map(row => (
            <Section key={row.id} title={row.title}>{() => (
              <ul aria-label={row.title}>{row.lines.map(line => <li key={line}>{line}</li>)}</ul>
            )}</Section>
          ))}
          {waiting.length > 0 && (
            <Section title={`Esperando datos (${waiting.length})`}>{() => (
              <ul className="blocks" aria-label="Esperando datos">
                {waiting.map(row => (
                  <li key={row.id}>
                    <p className="font-medium">{row.title}</p>
                    <p>Faltan datos: llevas {missing(row).join(' y ')}.</p>
                  </li>
                ))}
              </ul>
            )}</Section>
          )}
        </>
      )}
    </GlassCard>
  )
}
