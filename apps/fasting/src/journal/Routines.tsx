import { GlassCard } from '../../../../packages/shared-ui/components'
import type { JournalEntry } from '../data/schemas/journal'
import { routineDays, routines, type RoutineId } from '../domain/learning/routines'
import { useKitchen } from '../kitchen/useKitchen'
import { learns } from '../domain/learning/areas'
import { PatternList } from './PatternList'
import { useFasts } from './useFasts'
import { localDay } from '../domain/journal/summary'

/** Habits seen in the records. They describe what happened; they are not a plan to follow. */
export function Routines({ entries, visible }: { entries: readonly JournalEntry[]; visible: (key: 'hydration' | 'sleep') => boolean }) {
  const { fasts, failed } = useFasts()
  const kitchen = useKitchen()
  if (failed) return <GlassCard><p role="alert">No se pudo leer el historial de ayunos.</p></GlassCard>
  if (!fasts || !kitchen.records) return null
  const enabled = learns(kitchen.records, 'routines')
  const hidden: Partial<Record<RoutineId, boolean>> = { drinks: !visible('hydration'), sleep: !visible('sleep') }
  const list = routines(entries, fasts, localDay(new Date().toISOString())).filter(row => !hidden[row.id])
  return (
    <GlassCard className="space-y-3" aria-labelledby="routines-heading">
      <h2 id="routines-heading">Tus rutinas</h2>
      {!enabled ? <p>El aprendizaje está apagado. Se enciende en Perfil → Lo que Ritmo sabe de mí.</p> : (
        <>
          <p className="text-muted">Lo que muestran tus últimas {routineDays / 7} semanas, sin contar hoy. Describe lo
            que pasó; no es algo que tengas que cumplir.</p>
          <PatternList patterns={list} />
        </>
      )}
    </GlassCard>
  )
}
