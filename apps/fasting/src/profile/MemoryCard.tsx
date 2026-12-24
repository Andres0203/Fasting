import { useState } from 'react'
import { GlassCard, PrimaryButton, SecondaryButton } from '../../../../packages/shared-ui/components'
import { learningAreas, type KitchenOf, type LearningArea, type Subject } from '../data/schemas/kitchen'
import { localDay } from '../domain/journal/summary'
import { appetite } from '../domain/learning/appetite'
import { learningState, learns } from '../domain/learning/areas'
import { culinaryMemory } from '../domain/learning/culinary'
import { digestionMemory, evaluatedNeeded, windows } from '../domain/learning/digestion'
import { avoided } from '../domain/learning/restrictions'
import { routines } from '../domain/learning/routines'
import { Section } from '../journal/EntryList'
import { PatternList } from '../journal/PatternList'
import { useDisplay, type ApplyAppearance } from '../journal/useDisplay'
import { useFasts } from '../journal/useFasts'
import { useJournal } from '../journal/useJournal'
import { useKitchen, type Kitchen } from '../kitchen/useKitchen'

const areas: Record<LearningArea, [string, string]> = {
  cooking: ['Cocina', 'Lo que se repite y lo que valoras. Al pedir recetas o leer una carta se envía la parte que sirve.'],
  routines: ['Rutinas', 'Horarios y costumbres. No sale del teléfono.'],
  digestion: ['Alimentos y molestias', 'Coincidencias entre comidas evaluadas. No sale del teléfono; lo que marques evitar sí, como exclusión.'],
  appetite: ['Hambre y ansiedad', 'Relación con sueño, ayuno y horas. No sale del teléfono.'],
}
const saidAs: Record<Subject, [string, string]> = {
  like: ['Te gusta', 'No es un gusto tuyo'], dislike: ['No te gusta', 'No es algo que rechaces'],
  frequent: ['Ingrediente habitual', 'Ingrediente ignorado'], dish: ['Plato habitual', 'Plato ignorado'],
  recipe: ['Receta que te interesa', 'Receta que no te interesa'], avoid: ['Evitar en recetas', 'Coincidencia descartada'],
}
const diets = { omnivore: 'Sin restricción de tipo', vegetarian: 'Vegetariana', vegan: 'Vegana', pescatarian: 'Pescetariana', custom: 'Personalizada' }

function Answers({ kitchen, rows }: { kitchen: Kitchen; rows: KitchenOf<'verdict'>[] }) {
  const [confirming, setConfirming] = useState(false)
  if (!rows.length) return <p>Todavía no has respondido nada.</p>
  return (
    <>
      <ul className="blocks" aria-label="Respuestas">
        {rows.map(row => (
          <li key={row.id} className="space-y-2">
            <p>{saidAs[row.subject][row.answer === 'confirmed' ? 0 : 1]}: {row.name}</p>
            <div className="flex flex-wrap gap-2">
              <SecondaryButton disabled={kitchen.busy} aria-label={`Cambiar respuesta sobre ${row.name}`}
                onClick={() => void kitchen.write(store => store.answer(row.subject, row.name, row.answer === 'confirmed' ? 'rejected' : 'confirmed'))}>
                Cambiar a «{saidAs[row.subject][row.answer === 'confirmed' ? 1 : 0]}»
              </SecondaryButton>
              <SecondaryButton disabled={kitchen.busy} aria-label={`Borrar respuesta sobre ${row.name}`}
                onClick={() => void kitchen.write(store => store.remove(row))}>Borrar</SecondaryButton>
            </div>
          </li>
        ))}
      </ul>
      {!confirming ? <SecondaryButton onClick={() => setConfirming(true)}>Borrar todas mis respuestas</SecondaryButton> : (
        <div className="space-y-2">
          <p className="caution">Se borran tus respuestas, incluidos los alimentos que marcaste evitar. Comidas, recetas valoradas
            y demás registros no se tocan.</p>
          <div className="flex flex-wrap gap-2">
            <PrimaryButton disabled={kitchen.busy} onClick={() => void kitchen.write(async store => {
              for (const row of rows) await store.remove(row)
            }).then(done => { if (done) setConfirming(false) })}>Sí, borrar</PrimaryButton>
            <SecondaryButton onClick={() => setConfirming(false)}>Cancelar</SecondaryButton>
          </div>
        </div>
      )}
    </>
  )
}

function Memory({ applyAppearance }: { applyAppearance: ApplyAppearance }) {
  const journal = useJournal()
  const kitchen = useKitchen()
  const { fasts, failed } = useFasts()
  const display = useDisplay(applyAppearance)
  if (failed || journal.error) return <p role="alert">No se pudieron leer tus registros.</p>
  const records = kitchen.records
  const entries = journal.data?.entries
  if (!records || !entries || !fasts || !display) return kitchen.error ? <p role="alert">{kitchen.error}</p> : <p>Abriendo…</p>

  const today = localDay(new Date().toISOString())
  const { enabled, off } = learningState(records)
  const tastes = records.find((row): row is KitchenOf<'tastes'> => row.kind === 'tastes')
  const verdicts = records.filter((row): row is KitchenOf<'verdict'> => row.kind === 'verdict')
  const declared = [
    ['Alimentación', tastes?.diet ? diets[tastes.diet] : ''], ['Alergias', tastes?.allergies], ['No comes', tastes?.excluded],
    ['Te gusta', tastes?.likes], ['No te gusta', tastes?.dislikes], ['Evitas en recetas', avoided(records).join(', ')],
  ].filter(([, value]) => value)
  const cooking = culinaryMemory(entries, records, today)
  const hours = windows.find(value => String(value) === localStorage.getItem('ritmo-symptom-window')) ?? 6
  const digestion = digestionMemory(entries, records, today, hours)
  const coincidences = digestion.foods.filter(food => food.level === 'recurrent' || food.level === 'possible')

  return (
    <div className="space-y-3">
      {kitchen.error && <p role="alert">{kitchen.error}</p>}
      <p className="text-muted">Todo se calcula en este teléfono a partir de tus registros: si los corriges o borras, cambia solo.</p>
      <fieldset className="space-y-2" disabled={kitchen.busy}>
        <legend>Qué puede aprender</legend>
        <label className="choice">
          <input type="checkbox" checked={enabled} onChange={() => void kitchen.write(store => store.setLearning(!enabled))} />
          Aprender de mis registros
        </label>
        {learningAreas.map(area => (
          <div key={area}>
            <label className="choice">
              <input type="checkbox" disabled={!enabled} checked={enabled && !off.includes(area)}
                onChange={() => void kitchen.write(store => store.setLearning(off.includes(area), area))} />
              {areas[area][0]}
            </label>
            <p className="text-muted">{areas[area][1]}</p>
          </div>
        ))}
      </fieldset>
      <Section title="Lo que me dijiste">{() => (
        <>
          {declared.length === 0 && <p>Nada declarado todavía.</p>}
          {declared.map(([label, value]) => <p key={label}><strong>{label}:</strong> {value}</p>)}
          <p className="text-muted">Se cambia en Comidas → Gustos.</p>
        </>
      )}</Section>
      <Section title="Mis respuestas">{() => <Answers kitchen={kitchen} rows={verdicts} />}</Section>
      {learns(records, 'cooking') && (
        <Section title="Observado en la cocina">{() => (
          <>
            {cooking.dishes.length + cooking.ingredients.length === 0
              ? <p>Faltan datos para ver lo que se repite: hacen falta 3 días con la misma comida o ingrediente.</p>
              : (
                <p>Se repite: {[...cooking.dishes, ...cooking.ingredients.slice(0, 10)].map(row => `${row.name} (${row.days} días)`).join(', ')}.</p>
              )}
            <p>{cooking.hypotheses.length} gustos por confirmar, en Comidas → Gustos.</p>
          </>
        )}</Section>
      )}
      {learns(records, 'digestion') && (
        <Section title="Observado en alimentos y molestias">{() => (
          <>
            {!digestion.ready ? <p>Faltan datos: llevas {digestion.evaluated} de {evaluatedNeeded} comidas evaluadas, con alguna «Sin molestias».</p>
              : coincidences.length === 0 ? <p>Ningún alimento destaca con los datos actuales.</p>
                : coincidences.map(food => (
                  <p key={food.names.join()}>{food.names.join(' + ')}: molestias en {food.bad} de {food.days} días; sin él, {food.otherBad} de {food.otherDays}.</p>
                ))}
            <p className="text-muted">No indica causa. El detalle está en Bienestar.</p>
          </>
        )}</Section>
      )}
      {learns(records, 'routines') && (
        <Section title="Observado en mis rutinas">{() => (
          <PatternList patterns={routines(entries, fasts, today).filter(row =>
            !(row.id === 'drinks' && !display.visible('hydration')) && !(row.id === 'sleep' && !display.visible('sleep')))} />
        )}</Section>
      )}
      {learns(records, 'appetite') && (
        <Section title="Observado en hambre y ansiedad">{() => <PatternList patterns={appetite(entries, fasts, today)} />}</Section>
      )}
    </div>
  )
}

/** Everything the app remembers about the person, and their say over it. */
export function MemoryCard({ applyAppearance }: { applyAppearance: ApplyAppearance }) {
  return (
    <GlassCard className="space-y-3" aria-labelledby="memory-heading">
      <h2 id="memory-heading">Lo que Ritmo sabe de mí</h2>
      <Section title="Ver y controlar">{() => <Memory applyAppearance={applyAppearance} />}</Section>
    </GlassCard>
  )
}
