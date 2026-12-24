import { PrimaryButton, SecondaryButton } from '../../../../packages/shared-ui/components'
import type { JournalEntry } from '../data/schemas/journal'
import type { Subject } from '../data/schemas/kitchen'
import { culinaryMemory, habitDays, habitThreshold, tasteThreshold } from '../domain/learning/culinary'
import { learningState } from '../domain/learning/areas'
import { Section } from '../journal/EntryList'
import { mealLabels } from '../journal/forms'
import type { Kitchen } from './useKitchen'

const saidAs: Record<Subject, string> = {
  like: 'Te gusta', dislike: 'No te gusta', frequent: 'Ingrediente', dish: 'Plato', recipe: 'Receta', avoid: 'Evitar en recetas',
}

/** What was observed, why, and the person's say over it. */
export function Learned({ kitchen, entries, today }: { kitchen: Kitchen; entries: readonly JournalEntry[]; today: string }) {
  const records = kitchen.records!
  const memory = culinaryMemory(entries, records, today)
  const verdicts = records.filter(row => row.kind === 'verdict')
  const { enabled } = learningState(records)
  const answer = (subject: Subject, name: string, value: 'confirmed' | 'rejected') =>
    void kitchen.write(store => store.answer(subject, name, value))
  return (
    <section className="space-y-3" aria-labelledby="learned-heading">
      <h3 id="learned-heading">Lo que Ritmo ha observado</h3>
      <label className="choice">
        <input type="checkbox" key={String(enabled)} defaultChecked={enabled} disabled={kitchen.busy}
          onChange={() => void kitchen.write(store => store.setLearning(!enabled))} />
        Aprender de mis registros
      </label>
      {!memory.enabled ? <p>{enabled ? 'Cocina está apagada en Perfil → Lo que Ritmo sabe de mí.'
        : 'Apagado: no se observa nada ni se envía nada aprendido. Tus registros siguen guardados.'}</p> : (
        <>
          <p className="text-muted">Se calcula en tu teléfono. Solo al pedir recetas se envía la parte que sirve para eso.</p>
          {memory.ingredients.length + memory.dishes.length === 0 && (
            <p>{memory.progress.mealDays < habitThreshold
              ? `Faltan datos para ver lo que se repite: llevas ${memory.progress.mealDays} de ${habitThreshold} días con comidas.`
              : 'Todavía nada se repite en tres días distintos.'}</p>
          )}
          {memory.hypotheses.length === 0 && (
            <p>{memory.progress.ratedRecipes < tasteThreshold
              ? `Faltan datos para preguntarte por tus gustos: llevas ${memory.progress.ratedRecipes} de ${tasteThreshold} recetas valoradas.`
              : 'No hay gustos por confirmar: se pregunta cuando un ingrediente coincide en dos recetas valoradas igual.'}</p>
          )}
          {memory.hypotheses.length > 0 && (
            <ul className="blocks" aria-label="Por confirmar">
              {memory.hypotheses.map(row => (
                <li key={`${row.subject} ${row.name}`} className="space-y-2">
                  <p className="font-medium">¿{row.subject === 'like' ? 'Te gusta' : 'No te gusta'} {row.name}?</p>
                  <p>Está en {row.dishes.length} recetas que {row.subject === 'like' ? 'te gustaron' : 'no te gustaron'}: {row.dishes.join(', ')}.</p>
                  <div className="flex flex-wrap gap-2">
                    <PrimaryButton disabled={kitchen.busy} onClick={() => answer(row.subject, row.name, 'confirmed')}>Sí</PrimaryButton>
                    <SecondaryButton disabled={kitchen.busy} onClick={() => answer(row.subject, row.name, 'rejected')}>No es así</SecondaryButton>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {memory.ingredients.length + memory.dishes.length > 0 && (
            <Section title="Lo que se repite en tus comidas">{() => (
              <>
                <p className="text-muted">En los últimos {habitDays} días. Repetirlo no significa que sea tu favorito. Los
                  ingredientes salen de los desgloses estimados de tus comidas.</p>
                <ul className="blocks" aria-label="Se repite">
                  {[...memory.dishes.map(row => ({ subject: 'dish' as const, ...row, note: row.meal ? mealLabels[row.meal] : '' })),
                    ...memory.ingredients.slice(0, 15).map(row => ({ subject: 'frequent' as const, ...row, note: '' }))].map(row => (
                    <li key={`${row.subject} ${row.note} ${row.name}`} className="list-row">
                      <span>{row.name} · {row.note && `${row.note} · `}{row.days} días</span>
                      <SecondaryButton disabled={kitchen.busy} aria-label={`No tener en cuenta ${row.name}`}
                        onClick={() => answer(row.subject, row.name, 'rejected')}>Ignorar</SecondaryButton>
                    </li>
                  ))}
                </ul>
              </>
            )}</Section>
          )}
        </>
      )}
      {verdicts.length > 0 && (
        <Section title="Tus respuestas">{() => (
          <ul className="blocks" aria-label="Tus respuestas">
            {verdicts.map(row => (
              <li key={row.id} className="list-row">
                <span>{saidAs[row.subject]}: {row.name}{row.answer === 'rejected' && ' (descartado)'}</span>
                <SecondaryButton disabled={kitchen.busy} aria-label={`Borrar respuesta sobre ${row.name}`}
                  onClick={() => void kitchen.write(store => store.remove(row))}>Borrar</SecondaryButton>
              </li>
            ))}
          </ul>
        )}</Section>
      )}
    </section>
  )
}
