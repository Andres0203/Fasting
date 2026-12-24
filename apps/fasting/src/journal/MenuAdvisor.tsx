import { useState } from 'react'
import { PrimaryButton, SecondaryButton } from '../../../../packages/shared-ui/components'
import { menuPageChars, menuPages, menuSchema, verdicts, wishes, type Menu, type MenuRequest } from '../data/schemas/menu'
import { menuContext, restrictions } from '../domain/ai/context'
import { toLocalInput } from '../domain/fasting/timer'
import { localDay } from '../domain/journal/summary'
import { flagged } from '../domain/kitchen/plan'
import { effectiveTastes } from '../domain/learning/restrictions'
import { useKitchen } from '../kitchen/useKitchen'
import { latestAnswer } from './latest-answer'
import { adviseMenu, compressPhoto, loadCamera } from './meal-camera'
import type { Journal } from './useJournal'
import { dayLabel } from './PeriodTabs'

const wishLabels: Record<typeof wishes[number], string> = {
  meat: 'Prefiero carne', light: 'Algo liviano', hungry: 'Mucha hambre', treat: 'Darme un gusto', vegetarian: 'Vegetariano',
}
const verdictLabels: Record<typeof verdicts[number], string> = {
  good: 'Buena opción', adjust: 'Con cambios', caution: 'Tiene inconvenientes',
}
// The answer is kept so it can be read at the table; the photos are not.
const key = 'ritmo-menu'
const ask = latestAnswer()
type Last = { on: string; under: string; menu: Menu }

function loadLast(): Last | null {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? 'null') as Partial<Last> | null
    const menu = menuSchema.safeParse(value?.menu)
    return value?.on && value.under && menu.success ? { on: value.on, under: value.under, menu: menu.data } : null
  } catch {
    return null
  }
}

/** Reading text needs more pixels than a plate; the size is reduced until the page fits. */
async function page(file: File) {
  for (const side of [1600, 1200, 900]) {
    const image = await compressPhoto(file, side)
    if (image.length <= menuPageChars) return image
  }
  throw new Error('large')
}

export function MenuAdvisor({ journal, showCalories }: { journal: Journal; showCalories: boolean }) {
  const kitchen = useKitchen()
  const [images, setImages] = useState<string[]>([])
  const [chosen, setChosen] = useState<MenuRequest['wishes']>([])
  const [note, setNote] = useState('')
  const [working, setWorking] = useState(false)
  const [problem, setProblem] = useState('')
  const [last, setLast] = useState(loadLast)
  const config = loadCamera()
  if (!config) return <p>Para analizar una carta, activa primero la cámara: usa el mismo servidor.</p>
  if (!kitchen.records) return kitchen.error ? <p role="alert">{kitchen.error}</p> : <p>Abriendo…</p>

  const records = kitchen.records
  const today = localDay(new Date().toISOString())
  const request = () => menuContext(records, journal.data!.entries, images, chosen, note, today)
  const tastes = effectiveTastes(records)
  const pending = journal.data!.drafts.some(row => row.kind === 'meal')

  async function add(file: File | undefined) {
    if (!file) return
    setProblem('')
    try {
      const image = await page(file)
      setImages(current => [...current, image].slice(0, menuPages))
    } catch {
      setProblem('No se pudo leer esa imagen.')
    }
  }

  async function analyze() {
    if (working) return
    setWorking(true)
    setProblem('')
    const sent = request()
    const isLatest = ask()
    try {
      const next = { on: today, under: restrictions(sent), menu: await adviseMenu(config!, sent) }
      if (isLatest()) {
        setLast(next)
        setImages([])
        localStorage.setItem(key, JSON.stringify(next))
      }
    } catch (error) {
      setProblem((error as Error).message)
    }
    setWorking(false)
  }

  function choose(dish: Menu['dishes'][number]) {
    journal.keepDraft({
      kind: 'meal', entryId: null, revision: null,
      values: {
        type: '', description: dish.name, portion: '',
        kcalMin: showCalories && dish.kcalMin !== null ? String(dish.kcalMin) : '',
        kcalMax: showCalories && dish.kcalMax !== null ? String(dish.kcalMax) : '',
        items: '', at: toLocalInput(new Date().toISOString()), notes: '',
      },
    })
  }

  const current = restrictions(request())
  const dishes = last ? [...last.menu.dishes].map(dish => {
    // The device checks the words too, whatever the answer says.
    const warning = flagged(`${dish.name}, ${dish.changes}, ${dish.why}`, tastes)
    return { ...dish, warning, verdict: flagged(dish.name, tastes).length ? 'caution' as const : dish.verdict }
  }).sort((a, b) => verdicts.indexOf(a.verdict) - verdicts.indexOf(b.verdict)) : []

  return (
    <div className="space-y-3">
      <label className="profile-field">{images.length ? 'Añadir otra página' : 'Foto de la carta'}
        <input type="file" accept="image/*" disabled={working || images.length >= menuPages}
          onChange={event => { void add(event.target.files?.[0]); event.target.value = '' }} />
      </label>
      {images.length > 0 && (
        <>
          <div className="flex flex-wrap gap-2">
            {images.map((image, index) => <img key={index} className="menu-page" src={image} alt={`Página ${index + 1} de la carta`} />)}
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label="Qué te apetece">
            {wishes.map(wish => (
              <SecondaryButton key={wish} aria-pressed={chosen.includes(wish)}
                onClick={() => setChosen(chosen.includes(wish) ? chosen.filter(value => value !== wish) : [...chosen, wish])}>
                {wishLabels[wish]}
              </SecondaryButton>
            ))}
          </div>
          <label className="profile-field">Algo más (opcional)
            <input maxLength={300} value={note} onChange={event => setNote(event.target.value)} />
          </label>
          <p className="text-muted">Se enviarán las fotos, lo que marques aquí, tus gustos, alergias y exclusiones. OpenAI
            puede conservarlo hasta 30 días para detectar abusos. No incluyas personas ni datos de pago.</p>
          <div className="flex flex-wrap gap-2">
            <PrimaryButton disabled={working} onClick={() => void analyze()}>Enviar y recomendar</PrimaryButton>
            <SecondaryButton disabled={working} onClick={() => setImages([])}>Descartar fotos</SecondaryButton>
          </div>
          {working && <p role="status">Leyendo la carta…</p>}
        </>
      )}
      {problem && <p role="alert">{problem}</p>}
      {last && (
        <section className="space-y-3" aria-label="Recomendaciones de la carta">
          <h3>Última carta · {dayLabel(last.on)}</h3>
          {last.under !== current && (
            <p className="caution" role="alert">Se pidió antes de cambiar tus alergias, exclusiones o tipo de alimentación. Vuelve a analizarla.</p>
          )}
          {last.menu.note && <p>{last.menu.note}</p>}
          {dishes.length > 0 && (
            <ul className="blocks">
              {dishes.map((dish, index) => (
                <li key={index} className="space-y-2">
                  <p className="font-medium">{dish.name}{dish.price && ` · ${dish.price}`}</p>
                  <p>{verdictLabels[dish.verdict]}. {dish.why}</p>
                  {dish.warning.length > 0 && <p className="caution">Cuidado: menciona {dish.warning.join(', ')}.</p>}
                  {dish.changes && <p>Pide: {dish.changes}</p>}
                  {dish.ask && <p className="text-muted">Pregunta: {dish.ask}</p>}
                  {showCalories && dish.kcalMin !== null && dish.kcalMax !== null && <p className="text-muted">{dish.kcalMin}–{dish.kcalMax} kcal aprox.</p>}
                  <SecondaryButton disabled={pending} aria-label={`Elegí ${dish.name}`} onClick={() => choose(dish)}>Elegí este</SecondaryButton>
                </li>
              ))}
            </ul>
          )}
          {last.menu.drink && <p>Para beber: {last.menu.drink}</p>}
          {pending && <p className="text-muted">Tienes una comida a medias arriba: revísala y guárdala, o descártala.</p>}
          <p className="text-muted">La IA puede equivocarse: confirma alergias e ingredientes con el restaurante.</p>
        </section>
      )}
    </div>
  )
}
