import { Minus, Plus } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { SecondaryButton } from '../../../../packages/shared-ui/components'
import type { MealItem } from '../data/schemas/meal-analysis'
import { nextCount, portionCount, withCount } from '../domain/journal/portions'
import { Section } from './EntryList'

type Props = {
  items: MealItem[]
  change: (items: MealItem[]) => void
  showCalories: boolean
  /** Figures for a new ingredient: from earlier records, or asked to the server. */
  estimate: (name: string, quantity: string) => Promise<MealItem[]>
}

/** The breakdown of a meal: how much of each thing, and whatever was missing. */
export function Ingredients({ items, change, showCalories, estimate }: Props) {
  const [name, setName] = useState('')
  const [quantity, setQuantity] = useState('')
  const [kcal, setKcal] = useState('')
  const [working, setWorking] = useState(false)
  const [problem, setProblem] = useState('')

  // An answer that arrives after the list is gone belongs to a meal that is no longer on screen.
  const shown = useRef(true)
  useEffect(() => { shown.current = true; return () => { shown.current = false } }, [])

  async function add() {
    if (!name.trim() || working) return
    setProblem('')
    const own = Number(kcal)
    if (kcal.trim() && !(Number.isInteger(own) && own >= 0 && own <= 10000)) { setProblem('Escribe las calorías como un número entero.'); return }
    setWorking(true)
    try {
      const found = kcal.trim() ? [{ name: name.trim(), portion: quantity.trim(), kcalMin: own, kcalMax: own }]
        : await estimate(name.trim(), quantity.trim())
      if (!shown.current) return
      if (!found.length) setProblem('No se reconoció ese ingrediente. Puedes escribir sus calorías.')
      else if (items.length + found.length > 20) setProblem('Una comida admite hasta 20 ingredientes.')
      else {
        change([...items, ...found])
        setName('')
        setQuantity('')
        setKcal('')
      }
    } catch (error) {
      setProblem((error as Error).message)
    }
    setWorking(false)
  }
  // Enter adds the ingredient instead of saving the whole meal.
  const enter = (event: React.KeyboardEvent) => {
    if (event.key === 'Enter') { event.preventDefault(); void add() }
  }

  return (
    <div className="space-y-2">
      <ul className="fast-history" aria-label="Ingredientes estimados">
        {items.map((item, index) => {
          const count = portionCount(item)
          const set = (step: 1 | -1) => change(items.map((other, at) => at === index ? withCount(item, nextCount(count, step)) : other))
          return (
            <li key={index} className="space-y-2">
              <p>{item.name} · {item.portion}{showCalories && ` · ${item.kcalMin}–${item.kcalMax} kcal`}</p>
              <div className="flex flex-wrap items-center gap-2" role="group" aria-label={`Cantidad de ${item.name}`}>
                <SecondaryButton className="icon-button" aria-label={`Menos ${item.name}`} disabled={working || count <= .5} onClick={() => set(-1)}><Minus aria-hidden="true" /></SecondaryButton>
                <span className="amount" aria-live="polite">×{count === .5 ? '½' : count}</span>
                <SecondaryButton className="icon-button" aria-label={`Más ${item.name}`} disabled={working || count >= 20} onClick={() => set(1)}><Plus aria-hidden="true" /></SecondaryButton>
                <SecondaryButton disabled={working} aria-label={`Quitar ingrediente ${item.name}`} onClick={() => change(items.filter((_, at) => at !== index))}>Quitar</SecondaryButton>
              </div>
            </li>
          )
        })}
      </ul>
      {showCalories && (
        <Section title="Añadir un ingrediente">{() => (<>
          <label className="profile-field">Ingrediente
            <input maxLength={120} value={name} onChange={event => setName(event.target.value)} onKeyDown={enter} />
          </label>
          <label className="profile-field">Cantidad (opcional)
            <input maxLength={120} placeholder="1 cucharada" value={quantity} onChange={event => setQuantity(event.target.value)} onKeyDown={enter} />
          </label>
          <label className="profile-field">Calorías, si las sabes
            <input inputMode="numeric" maxLength={5} value={kcal} onChange={event => setKcal(event.target.value)} onKeyDown={enter} />
          </label>
          <SecondaryButton disabled={working || !name.trim()} onClick={() => void add()}>{working ? 'Calculando…' : 'Añadir ingrediente'}</SecondaryButton>
          <p className="text-muted">Sin calorías escritas, un ingrediente nuevo se envía a OpenAI: solo su nombre y cantidad.</p>
          {problem && <p role="alert">{problem}</p>}
        </>)}</Section>
      )}
    </div>
  )
}
