import { useEffect, useRef, useState } from 'react'
import { SecondaryButton } from '../../../../packages/shared-ui/components'
import type { JournalEntry } from '../data/schemas/journal'
import { estimateContext } from '../domain/ai/context'
import { matchingMeals, plain } from '../domain/journal/known-meals'
import type { Values } from './EntryList'
import { estimateValues, mealForm, mealItems } from './forms'
import { Ingredients } from './Ingredients'
import { estimateMeal, loadCamera } from './meal-camera'

type Props = { entries: readonly JournalEntry[]; values: Values; fill: (changes: Values) => void; showCalories: boolean }

/**
 * Fills a typed meal. Records come first and cost nothing; the server is only asked for a meal
 * that has no figures yet, and only when the person taps.
 */
export function MealAssist({ entries, values, fill, showCalories }: Props) {
  const [working, setWorking] = useState(false)
  const [note, setNote] = useState('')
  const [problem, setProblem] = useState('')
  // The answer arrives later: apply it to what is on screen by then, if it is still the same meal.
  const latest = useRef<{ values: Values; fill: Props['fill'] } | null>({ values, fill })
  useEffect(() => { latest.current = { values, fill } })
  useEffect(() => () => { latest.current = null }, [])
  const description = values.description?.trim() ?? ''
  const portion = values.portion?.trim() ?? ''
  const items = mealItems(values.items)
  const matches = items.length ? [] : matchingMeals(entries, description).slice(0, 3)
  const config = loadCamera()

  /** One more ingredient: an identical one already recorded costs nothing. */
  async function ingredient(name: string, quantity: string) {
    const known = entries.flatMap(row => row.kind === 'meal' ? row.items : [])
      .find(item => plain(item.name) === plain(name) && plain(item.portion) === plain(quantity))
    if (known) return [known]
    if (!config) throw new Error('Para calcularlo activa la cámara, que usa el mismo servidor, o escribe sus calorías.')
    return (await estimateMeal(config, estimateContext(name, quantity))).items
  }

  async function calculate() {
    setProblem('')
    setNote('')
    const same = matchingMeals(entries, description).find(({ meal }) => meal.kcalMin !== null
      && plain(meal.description) === plain(description) && plain(meal.portion) === plain(portion))
    if (same) {
      fill(mealForm.toValues(same.meal))
      setNote('Ya la habías registrado: se usan esos datos, sin nuevo análisis.')
      return
    }
    if (!config) { setProblem('Para calcular una comida nueva, activa primero la cámara: usa el mismo servidor.'); return }
    setWorking(true)
    try {
      const found = await estimateMeal(config, estimateContext(description, portion))
      const now = latest.current
      if (now && now.values.description?.trim() === description && (now.values.portion?.trim() ?? '') === portion) {
        if (found.items.length === 0) setProblem('No se reconoció comida en ese texto.')
        else {
          now.fill(estimateValues(found.items))
          setNote(found.assumptions)
        }
      }
    } catch (error) {
      setProblem((error as Error).message)
    }
    setWorking(false)
  }

  return (
    <div className="space-y-2">
      {matches.length > 0 && (
        <div className="space-y-2" role="group" aria-label="Ya registradas">
          <p className="text-muted">Ya registradas</p>
          {matches.map(({ meal }) => (
            <SecondaryButton key={meal.id} className="known-meal" onClick={() => {
              fill(mealForm.toValues(meal))
              setNote('Datos tomados de tus registros.')
            }}>
              {[meal.description, meal.portion, showCalories && meal.kcalMin !== null && `${meal.kcalMin}–${meal.kcalMax} kcal`]
                .filter(Boolean).join(' · ')}
            </SecondaryButton>
          ))}
        </div>
      )}
      {showCalories && items.length === 0 && (
        <>
          <SecondaryButton disabled={working || !description} onClick={() => void calculate()}>
            {working ? 'Calculando…' : 'Calcular calorías'}
          </SecondaryButton>
          <p className="text-muted">Una comida nueva se envía a OpenAI: solo su nombre y porción.</p>
        </>
      )}
      {items.length > 0 && (
        <Ingredients items={items} showCalories={showCalories} estimate={ingredient} change={next => {
          latest.current?.fill(next.length ? estimateValues(next) : { items: '', kcalMin: '', kcalMax: '' })
        }} />
      )}
      {note && <p role="status">{note}</p>}
      {problem && <p role="alert">{problem}</p>}
    </div>
  )
}
