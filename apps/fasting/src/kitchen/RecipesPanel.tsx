import { useState } from 'react'
import { PrimaryButton, SecondaryButton } from '../../../../packages/shared-ui/components'
import { mealTypes } from '../data/schemas/journal'
import type { KitchenOf } from '../data/schemas/kitchen'
import type { JournalEntry } from '../data/schemas/journal'
import { recipesSchema, type Recipe, type RecipeMemory, type Recipes } from '../data/schemas/recipes'
import { plain } from '../domain/journal/known-meals'
import { flagged } from '../domain/kitchen/plan'
import { recipesContext, restrictions } from '../domain/ai/context'
import { latestAnswer } from '../journal/latest-answer'
import { mealLabels } from '../journal/forms'
import { loadCamera, suggestRecipes } from '../journal/meal-camera'
import { dayLabel } from '../journal/PeriodTabs'
import { Section } from '../journal/EntryList'
import { Cooked } from './Cooked'
import { comingDays } from './Plan'
import type { Kitchen } from './useKitchen'

// The last suggestions stay on the device so a paid answer is not lost by leaving the screen.
const key = 'ritmo-recipes'

const ask = latestAnswer()

type Last = Recipes & { under: string | null }

function loadLast(): Last | null {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? 'null') as { under?: unknown } | null
    const { under, ...answer } = value ?? {}
    const parsed = recipesSchema.safeParse(answer)
    // Answers kept by earlier versions do not say under which restrictions they were asked.
    return parsed.success ? { ...parsed.data, under: typeof under === 'string' ? under : null } : null
  } catch {
    return null
  }
}

function RecipeCard({ recipe, saved, kitchen, tastes, today }: {
  recipe: Recipe; saved: KitchenOf<'recipe'> | null; kitchen: Kitchen; tastes: KitchenOf<'tastes'> | null; today: string
}) {
  const [date, setDate] = useState(today)
  const [meal, setMeal] = useState<typeof mealTypes[number]>('lunch')
  const [notice, setNotice] = useState('')
  const records = kitchen.records!
  const have = new Set(records.flatMap(row => row.kind === 'pantry' || row.kind === 'shopping' ? [plain(row.name)] : []))
  const missing = recipe.ingredients.filter(item => !item.atHome && !have.has(plain(item.name)))
  const cookedToday = records.some(row => row.kind === 'cooked' && row.date === today && plain(row.title) === plain(recipe.title))
  const warning = flagged([recipe.title, ...recipe.ingredients.map(item => item.name)].join(', '), tastes)

  function run(operation: Parameters<Kitchen['write']>[0], done: string) {
    setNotice('')
    void kitchen.write(operation).then(ok => { if (ok) setNotice(done) })
  }

  return (
    <li className="space-y-2">
      <h3 className="font-medium">{recipe.title}</h3>
      <p className="text-muted">{recipe.minutes} min · {recipe.servings} {recipe.servings === 1 ? 'porción' : 'porciones'}
        {' '}· {recipe.kcalMin}–{recipe.kcalMax} kcal aprox. por porción</p>
      {warning.length > 0 && <p className="caution" role="alert">Cuidado: menciona algo que marcaste: {warning.join(', ')}.</p>}
      <Section title="Ingredientes y pasos">{() => (
        <>
          <ul>
            {recipe.ingredients.map((item, index) => (
              <li key={index}>{item.name}{item.quantity && ` · ${item.quantity}`}{!item.atHome && ' (no lo tienes)'}</li>
            ))}
          </ul>
          <ol className="recipe-steps">{recipe.steps.map((step, index) => <li key={index}>{step}</li>)}</ol>
        </>
      )}</Section>
      <div className="flex flex-wrap gap-2">
        {saved
          ? <SecondaryButton disabled={kitchen.busy} aria-label={`Quitar receta ${recipe.title}`}
              onClick={() => run(store => store.remove(saved), '')}>Quitar de guardadas</SecondaryButton>
          : <PrimaryButton disabled={kitchen.busy}
              onClick={() => run(store => store.save({ kind: 'recipe', recipe }), 'Receta guardada.')}>Guardar receta</PrimaryButton>}
        <SecondaryButton disabled={kitchen.busy || cookedToday} onClick={() => run(store => store.save({
          kind: 'cooked', title: recipe.title, date: today, ingredients: recipe.ingredients.slice(0, 30).map(item => item.name),
          rating: null, satiety: null, minutes: null, changes: '',
        }), 'Anotada en Preparadas: cuéntame abajo qué tal.')}>La preparé</SecondaryButton>
        {!saved && <SecondaryButton disabled={kitchen.busy} aria-label={`No me interesa ${recipe.title}`}
          onClick={() => run(store => store.answer('recipe', recipe.title, 'rejected'), '')}>No me interesa</SecondaryButton>}
        {missing.length > 0 && <SecondaryButton disabled={kitchen.busy} onClick={() => run(
          store => store.add(missing.map(item => ({ kind: 'shopping', name: item.name, quantity: item.quantity.slice(0, 40), done: false }))),
          'Lo que falta quedó en la lista de compras.')}>Lo que falta a la lista</SecondaryButton>}
      </div>
      <Section title="Añadir al plan">{() => (
        <>
          <label className="profile-field">Día
            <select value={date} onChange={event => setDate(event.target.value)}>
              {comingDays(today).map(day => <option key={day} value={day}>{day === today ? 'Hoy' : dayLabel(day)}</option>)}
            </select>
          </label>
          <label className="profile-field">Momento
            <select value={meal} onChange={event => setMeal(event.target.value as typeof meal)}>
              {mealTypes.map(type => <option key={type} value={type}>{mealLabels[type]}</option>)}
            </select>
          </label>
          <SecondaryButton disabled={kitchen.busy} onClick={() => run(store => store.save({
            kind: 'plan', date, meal, description: recipe.title, portion: '1 porción', eaten: false,
          }), 'Añadida al plan.')}>Poner en el plan</SecondaryButton>
        </>
      )}</Section>
      {notice && <p role="status">{notice}</p>}
    </li>
  )
}

/** The learned part of a request, in words, so it can be read before sending. */
function Sent({ memory }: { memory: RecipeMemory }) {
  const lines = [
    ['Te gusta', memory.likes], ['No te gusta', memory.dislikes], ['Aparece a menudo', memory.frequent],
    ['Platos habituales de este momento', memory.usualDishes],
    ['Recetas que valoraste bien', memory.liked.map(dish => dish.changes ? `${dish.title} (${dish.changes})` : dish.title)],
    ['Para no repetir', memory.avoid],
    ['Tiempo habitual de cocina', memory.minutes === null ? [] : [`${memory.minutes} min`]],
  ] as const
  return (
    <ul aria-label="Lo aprendido que se envía">
      {lines.filter(([, values]) => values.length).map(([label, values]) => <li key={label}>{label}: {values.join(', ')}</li>)}
    </ul>
  )
}

export function RecipesPanel({ kitchen, entries, tastes, today }: {
  kitchen: Kitchen; entries: readonly JournalEntry[]; tastes: KitchenOf<'tastes'> | null; today: string
}) {
  const [meal, setMeal] = useState<typeof mealTypes[number]>('lunch')
  const [extras, setExtras] = useState(true)
  const [asking, setAsking] = useState(false)
  const [working, setWorking] = useState(false)
  const [problem, setProblem] = useState('')
  const [last, setLast] = useState(loadLast)
  const config = loadCamera()
  const records = kitchen.records!
  const saved = records.filter(row => row.kind === 'recipe')
  const request = recipesContext(records, entries, meal, extras, today)
  const { pantry, memory } = request
  const dismissed = new Set(records.flatMap(row => row.kind === 'verdict' && row.subject === 'recipe' && row.answer === 'rejected'
    ? [plain(row.name)] : []))
  const same = (recipe: Recipe) => saved.find(row => plain(row.recipe.title) === plain(recipe.title)) ?? null

  async function suggest() {
    if (working) return
    setWorking(true)
    setProblem('')
    const isLatest = ask()
    try {
      const found = { ...await suggestRecipes(config!, request), under: restrictions(request) }
      if (isLatest()) {
        setLast(found)
        setAsking(false)
        localStorage.setItem(key, JSON.stringify(found))
      }
    } catch (error) {
      setProblem((error as Error).message)
    }
    setWorking(false)
  }

  const fresh = last?.recipes.filter(recipe => !same(recipe) && !dismissed.has(plain(recipe.title))) ?? []
  return (
    <div className="space-y-3">
      <label className="profile-field">Para
        <select value={meal} onChange={event => setMeal(event.target.value as typeof meal)}>
          {mealTypes.map(type => <option key={type} value={type}>{mealLabels[type]}</option>)}
        </select>
      </label>
      <label className="choice">
        <input type="checkbox" checked={extras} onChange={event => setExtras(event.target.checked)} />
        Puede usar algunos ingredientes que no tengo
      </label>
      {!config ? <p>Para pedir recetas, activa primero la cámara en el Diario: usa el mismo servidor.</p>
        : !asking ? (
          <PrimaryButton disabled={pantry.length === 0 && !extras} onClick={() => { setAsking(true); setProblem('') }}>
            Proponer recetas
          </PrimaryButton>
        ) : (
          <>
            <p>Se enviarán a tu servidor y a OpenAI lo que tienes en la despensa ({pantry.length}), tus gustos y
              alergias{memory ? ', y esto que Ritmo ha aprendido' : ''}. OpenAI puede conservarlo hasta 30 días para detectar abusos.</p>
            {memory && <Sent memory={memory} />}
            <div className="flex flex-wrap gap-2">
              <PrimaryButton disabled={working} onClick={() => void suggest()}>Enviar y proponer</PrimaryButton>
              <SecondaryButton disabled={working} onClick={() => setAsking(false)}>Cancelar</SecondaryButton>
            </div>
            {working && <p role="status">Pensando recetas…</p>}
          </>
        )}
      {problem && <p role="alert">{problem}</p>}
      <p className="text-muted">La IA puede equivocarse con las alergias: revisa siempre ingredientes y etiquetas.</p>
      {last?.under && last.under !== restrictions(request) && fresh.length > 0 && (
        <p className="caution" role="alert">Estas propuestas se pidieron antes de cambiar tus alergias, exclusiones o
          tipo de alimentación. Pide otras.</p>
      )}
      {last && last.note && <p>{last.note}</p>}
      {fresh.length > 0 && (
        <>
          <h3>Propuestas</h3>
          <ul className="blocks" aria-label="Propuestas">
            {fresh.map(recipe => <RecipeCard key={recipe.title} recipe={recipe} saved={null} kitchen={kitchen} tastes={tastes} today={today} />)}
          </ul>
        </>
      )}
      <Cooked kitchen={kitchen} />
      {saved.length > 0 && (
        <>
          <h3>Guardadas</h3>
          <ul className="blocks" aria-label="Recetas guardadas">
            {saved.map(row => <RecipeCard key={row.id} recipe={row.recipe} saved={row} kitchen={kitchen} tastes={tastes} today={today} />)}
          </ul>
        </>
      )}
    </div>
  )
}
