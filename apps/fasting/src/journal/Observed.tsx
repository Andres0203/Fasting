import { useState } from 'react'
import { GlassCard, PrimaryButton, SecondaryButton } from '../../../../packages/shared-ui/components'
import type { JournalEntry } from '../data/schemas/journal'
import { appetite } from '../domain/learning/appetite'
import { digestionDays, digestionMemory, evaluatedNeeded, windows, type Food, type Level } from '../domain/learning/digestion'
import { learns } from '../domain/learning/areas'
import { avoided } from '../domain/learning/restrictions'
import { localDay } from '../domain/journal/summary'
import { useKitchen, type Kitchen } from '../kitchen/useKitchen'
import { Section } from './EntryList'
import { PatternList } from './PatternList'
import { useFasts } from './useFasts'

const windowKey = 'ritmo-symptom-window'
const loadWindow = () => windows.find(value => String(value) === localStorage.getItem(windowKey)) ?? 6

const headings: Record<Level, string> = {
  recurrent: 'Coincidencia que se repite', possible: 'Posible coincidencia', tolerated: 'Sin molestias observadas',
  unclear: 'Sin diferencia clara', insufficient: 'Todavía sin evidencia suficiente',
}

function Detail({ food }: { food: Food }) {
  return (
    <>
      <p>Molestias en {food.bad} de {food.days} días evaluados en que lo comiste; sin él, en {food.otherBad} de {food.otherDays}.</p>
      {food.names.length > 1 && <p className="text-muted">Siempre los comiste juntos: no se pueden distinguir.</p>}
      {food.shortSleep + food.stress > 0 && (
        <p className="text-muted">De esos días con molestias, {food.shortSleep} con poco sueño y {food.stress} con estrés.</p>
      )}
    </>
  )
}

function Foods({ kitchen, entries, today }: { kitchen: Kitchen; entries: readonly JournalEntry[]; today: string }) {
  const [hours, setHours] = useState(loadWindow)
  const records = kitchen.records!
  const memory = digestionMemory(entries, records, today, hours)
  const chosen = avoided(records)
  const of = (level: Level) => memory.foods.filter(food => food.level === level)
  const flagged = [...of('recurrent'), ...of('possible')]
  const answer = (food: Food, value: 'confirmed' | 'rejected') => void kitchen.write(async store => {
    for (const name of food.names) await store.answer('avoid', name, value)
  })
  return (
    <div className="space-y-3">
      <h3>Comidas y molestias</h3>
      <label className="profile-field">Molestias hasta cuánto después de comer
        <select value={hours} onChange={event => {
          const next = windows.find(value => String(value) === event.target.value) ?? 6
          localStorage.setItem(windowKey, String(next))
          setHours(next)
        }}>
          {windows.map(value => <option key={value} value={value}>{value} horas</option>)}
        </select>
      </label>
      {!memory.ready ? (
        <p>Faltan datos: llevas {memory.evaluated} de {evaluatedNeeded} comidas evaluadas
          {memory.fine === 0 && ', y ninguna «Sin molestias»'}. Anota en cada comida cómo te cayó, también cuando te siente
          bien: sin eso no hay con qué comparar.</p>
      ) : (
        <>
          <p className="text-muted">{memory.evaluated} comidas evaluadas en {digestionDays} días. Que coincidan no significa
            que una cosa cause la otra; no es un diagnóstico.</p>
          {flagged.length === 0 && <p>Ningún alimento destaca con los datos actuales.</p>}
          {flagged.length > 0 && (
            <ul className="blocks" aria-label="Coincidencias">
              {flagged.map(food => (
                <li key={food.names.join()} className="space-y-2">
                  <p className="font-medium">{food.names.join(' + ')}</p>
                  <p>{headings[food.level]}.</p>
                  <Detail food={food} />
                  <div className="flex flex-wrap gap-2">
                    <PrimaryButton disabled={kitchen.busy} onClick={() => answer(food, 'confirmed')}>Evitar en recetas</PrimaryButton>
                    <SecondaryButton disabled={kitchen.busy} onClick={() => answer(food, 'rejected')}>No es así</SecondaryButton>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {(['tolerated', 'unclear'] as const).filter(level => of(level).length).map(level => (
            <Section key={level} title={`${headings[level]} (${of(level).length})`}>{() => (
              <ul className="blocks" aria-label={headings[level]}>
                {of(level).map(food => <li key={food.names.join()}><p className="font-medium">{food.names.join(' + ')}</p><Detail food={food} /></li>)}
              </ul>
            )}</Section>
          ))}
          {of('insufficient').length > 0 && <p className="text-muted">{of('insufficient').length} alimentos aún sin evidencia suficiente.</p>}
        </>
      )}
      {chosen.length > 0 && (
        <>
          <p>Evitas en recetas: {chosen.join(', ')}. Puedes deshacerlo en Comidas → Gustos, en «Tus respuestas».</p>
          {chosen.length >= 4 && <p className="caution">Excluir muchos alimentos puede empobrecer tu alimentación. Conviene revisarlo con un profesional.</p>}
        </>
      )}
    </div>
  )
}

/** What the wellbeing records show so far. */
export function Observed({ entries }: { entries: readonly JournalEntry[] }) {
  const { fasts, failed } = useFasts()
  const kitchen = useKitchen()
  if (failed) return <GlassCard><p role="alert">No se pudo leer el historial de ayunos.</p></GlassCard>
  if (!fasts || !kitchen.records) return null
  const foods = learns(kitchen.records, 'digestion')
  const hunger = learns(kitchen.records, 'appetite')
  const today = localDay(new Date().toISOString())
  return (
    <GlassCard className="space-y-4" aria-labelledby="observed-heading">
      <h2 id="observed-heading">Lo que se observa</h2>
      {kitchen.error && <p role="alert">{kitchen.error}</p>}
      {!foods && !hunger && <p>El aprendizaje está apagado. Se enciende en Perfil → Lo que Ritmo sabe de mí.</p>}
      {foods && <Foods kitchen={kitchen} entries={entries} today={today} />}
      {hunger && (
        <>
          <h3>Hambre y ansiedad</h3>
          <PatternList patterns={appetite(entries, fasts, today)} />
        </>
      )}
      {(foods || hunger) && <p className="text-muted">Si hay molestias intensas o persistentes, consulta a un médico.</p>}
    </GlassCard>
  )
}
