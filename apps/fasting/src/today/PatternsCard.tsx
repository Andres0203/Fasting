import { useState } from 'react'
import { PrimaryButton, SecondaryButton } from '../../../../packages/shared-ui/components'
import { patternsSchema, type Patterns, type PatternsRequest } from '../data/schemas/patterns'
import { analyzePatterns, loadCamera } from '../journal/meal-camera'
import { latestAnswer } from '../journal/latest-answer'
import { dayLabel } from '../journal/PeriodTabs'

// Kept on this device so a paid result is not lost on leaving the screen.
const key = 'ritmo-patterns'
const minimumDays = 3
const ask = latestAnswer()

function loadLast(): { on: string; result: Patterns } | null {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? 'null') as { on?: unknown; result?: unknown } | null
    const result = patternsSchema.safeParse(value?.result)
    return typeof value?.on === 'string' && result.success ? { on: value.on, result: result.data } : null
  } catch {
    return null
  }
}

/** Nothing is sent until the person reads what goes and confirms. */
export function PatternsCard({ days, today }: { days: () => PatternsRequest['days']; today: string }) {
  const [asking, setAsking] = useState(false)
  const [working, setWorking] = useState(false)
  const [problem, setProblem] = useState('')
  const [last, setLast] = useState(loadLast)
  const config = loadCamera()

  async function analyze() {
    if (working) return
    const request = { days: days() }
    if (request.days.length < minimumDays) {
      setProblem(`Registra al menos ${minimumDays} días para que haya algo que comparar.`)
      return
    }
    setWorking(true)
    setProblem('')
    const isLatest = ask()
    try {
      const next = { on: today, result: await analyzePatterns(config!, request) }
      if (isLatest()) {
        setLast(next)
        setAsking(false)
        localStorage.setItem(key, JSON.stringify(next))
      }
    } catch (error) {
      setProblem((error as Error).message)
    }
    setWorking(false)
  }

  return (
    <section className="space-y-3" aria-label="Patrones">
      {!config ? <p>Para analizar patrones, activa primero la cámara en Comidas: usa el mismo servidor.</p>
        : !asking ? <SecondaryButton onClick={() => { setAsking(true); setProblem('') }}>Analizar mis patrones</SecondaryButton>
          : (
            <>
              <p>Se enviarán a tu servidor y a OpenAI los últimos 30 días: horas y descripciones de comidas, ayunos,
                sueño, líquidos, síntomas, hambre y ansiedad. No van tu nombre, peso ni notas. OpenAI puede
                conservarlo hasta 30 días para detectar abusos.</p>
              <div className="flex flex-wrap gap-2">
                <PrimaryButton disabled={working} onClick={() => void analyze()}>Enviar y analizar</PrimaryButton>
                <SecondaryButton disabled={working} onClick={() => setAsking(false)}>Cancelar</SecondaryButton>
              </div>
              {working && <p role="status">Analizando…</p>}
            </>
          )}
      {problem && <p role="alert">{problem}</p>}
      {last && (
        <>
          <h3>Último análisis · {dayLabel(last.on)}</h3>
          {last.result.patterns.length === 0 ? <p>No se vieron patrones claros.</p> : (
            <ul className="fast-history">
              {last.result.patterns.map((pattern, index) => (
                <li key={index}><p className="font-medium">{pattern.title}</p><p>{pattern.detail}</p></li>
              ))}
            </ul>
          )}
          <p>{last.result.limits}</p>
          <p className="text-muted">Son coincidencias en tus registros, no causas ni un diagnóstico.</p>
        </>
      )}
    </section>
  )
}
