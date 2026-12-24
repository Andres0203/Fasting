import { useState } from 'react'
import { PrimaryButton, SecondaryButton } from '../../../../packages/shared-ui/components'
import { mealTypes } from '../data/schemas/journal'
import type { KitchenOf } from '../data/schemas/kitchen'
import { toLocalInput } from '../domain/fasting/timer'
import { knownMeals, plain } from '../domain/journal/known-meals'
import { lastDays } from '../domain/journal/summary'
import { flagged, knownFor, missingIngredients, planFor } from '../domain/kitchen/plan'
import { mealForm, mealLabels } from '../journal/forms'
import { dayLabel } from '../journal/PeriodTabs'
import type { Journal } from '../journal/useJournal'
import type { Kitchen } from './useKitchen'

/** Today and the six days after it, in local calendar days. */
export function comingDays(today: string) {
  const [year, month, day] = today.split('-').map(Number)
  return lastDays(toLocalInput(new Date(year, month - 1, day + 6, 12).toISOString()).slice(0, 10), 7).reverse()
}

export function Plan({ kitchen, journal, tastes, today }: {
  kitchen: Kitchen; journal: Journal; tastes: KitchenOf<'tastes'> | null; today: string
}) {
  const [date, setDate] = useState(today)
  const [meal, setMeal] = useState<typeof mealTypes[number]>('lunch')
  const [description, setDescription] = useState('')
  const [portion, setPortion] = useState('')
  const [notice, setNotice] = useState('')
  const records = kitchen.records!
  const entries = journal.data!.entries
  const days = comingDays(today)
  const week = days.flatMap(day => planFor(records, day))
  const usual = knownMeals(entries).slice(0, 30)
  const busy = kitchen.busy || journal.busy

  async function eat(plan: KitchenOf<'plan'>) {
    const known = knownFor(entries, plan.description)
    const recipe = records.filter(row => row.kind === 'recipe')
      .find(row => plain(row.recipe.title) === plain(plan.description))?.recipe
    const saved = await journal.write(store => store.save({
      ...(known ? mealForm.toFields(mealForm.toValues(known))
        : { kcalMin: recipe?.kcalMin ?? null, kcalMax: recipe?.kcalMax ?? null }),
      kind: 'meal', type: plan.meal, description: plan.description, portion: plan.portion || known?.portion || null,
      at: new Date().toISOString(), notes: null,
    } as Parameters<typeof store.save>[0], null, true), 'Comida registrada en el diario.')
    if (saved) await kitchen.write(store => store.save({ ...plan, eaten: true }, plan))
  }

  function shop(plans: KitchenOf<'plan'>[]) {
    const { names, without } = missingIngredients(plans, records, entries)
    void kitchen.write(store => store.add(names.map(name => ({ kind: 'shopping', name, quantity: '', done: false })))).then(done => {
      if (!done) return
      setNotice(`${names.length === 0 ? 'No hay ingredientes nuevos para la lista.' : `Se añadieron ${names.length} ingredientes a la lista.`}${
        without ? ` ${without} comidas no tienen ingredientes guardados: calcúlalas en el Diario.` : ''}`)
    })
  }

  return (
    <div className="space-y-3">
      <form className="space-y-3" noValidate aria-label="Planificar comida" onSubmit={event => {
        event.preventDefault()
        setNotice('')
        void kitchen.write(store => store.save({ kind: 'plan', date, meal, description, portion, eaten: false }))
          .then(done => { if (done) { setDescription(''); setPortion('') } })
      }}>
        <label className="profile-field">Para el día
          <select value={date} onChange={event => setDate(event.target.value)}>
            {days.map(day => <option key={day} value={day}>{day === today ? 'Hoy' : dayLabel(day)}</option>)}
          </select>
        </label>
        <label className="profile-field">Comida
          <select value={meal} onChange={event => setMeal(event.target.value as typeof meal)}>
            {mealTypes.map(key => <option key={key} value={key}>{mealLabels[key]}</option>)}
          </select>
        </label>
        <label className="profile-field">Qué planeas comer
          <input maxLength={200} list="usual-meals" value={description} onChange={event => setDescription(event.target.value)} />
        </label>
        <datalist id="usual-meals">{usual.map(({ meal }) => <option key={meal.id} value={meal.description} />)}</datalist>
        <label className="profile-field">Porción (opcional)
          <input maxLength={120} value={portion} onChange={event => setPortion(event.target.value)} />
        </label>
        <PrimaryButton type="submit" disabled={busy || !description.trim()}>Añadir al plan</PrimaryButton>
      </form>
      {week.length > 0 && <SecondaryButton disabled={busy} onClick={() => shop(week.filter(row => !row.eaten))}>
        Pasar ingredientes de la semana a la lista
      </SecondaryButton>}
      {notice && <p role="status">{notice}</p>}
      {week.length === 0 && <p>Sin comidas planificadas. El plan es una guía: puedes cambiarlo cuando quieras.</p>}
      {days.map(day => {
        const planned = planFor(records, day)
        return planned.length === 0 ? null : (
          <div key={day} className="space-y-2">
            <h3>{day === today ? 'Hoy' : dayLabel(day)}</h3>
            <ul className="blocks" aria-label={`Plan: ${day === today ? 'Hoy' : dayLabel(day)}`}>
              {planned.map(row => {
                const warning = flagged(row.description, tastes)
                return (
                  <li key={row.id} className="space-y-2">
                    <p className="font-medium">{mealLabels[row.meal]}{row.eaten && ' · registrada'}</p>
                    <p>{row.description}{row.portion && ` · ${row.portion}`}</p>
                    {warning.length > 0 && <p className="caution">Contiene algo que marcaste: {warning.join(', ')}.</p>}
                    <div className="flex flex-wrap gap-2">
                      {day === today && !row.eaten && <PrimaryButton disabled={busy} onClick={() => void eat(row)}>Ya la comí</PrimaryButton>}
                      <SecondaryButton disabled={busy} aria-label={`Quitar del plan: ${row.description}`}
                        onClick={() => void kitchen.write(store => store.remove(row))}>Quitar</SecondaryButton>
                    </div>
                  </li>
                )
              })}
            </ul>
          </div>
        )
      })}
    </div>
  )
}
