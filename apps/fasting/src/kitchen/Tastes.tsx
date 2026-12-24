import { useState } from 'react'
import { SecondaryButton } from '../../../../packages/shared-ui/components'
import { dietTypeSchema, type DietType } from '../data/schemas/enums'
import type { KitchenOf } from '../data/schemas/kitchen'
import type { Kitchen } from './useKitchen'

const diets: Record<DietType, string> = {
  omnivore: 'De todo', vegetarian: 'Vegetariana', vegan: 'Vegana', pescatarian: 'Con pescado, sin carne', custom: 'Otra',
}
const texts = [
  ['allergies', 'Alergias o intolerancias'], ['excluded', 'Alimentos que no como'],
  ['likes', 'Lo que me gusta'], ['dislikes', 'Lo que no me gusta mucho'],
] as const

/** Saved when leaving each field, so nothing is lost by moving to another screen. */
export function Tastes({ kitchen, saved }: { kitchen: Kitchen; saved: KitchenOf<'tastes'> | null }) {
  const [value, setValue] = useState(() => ({
    diet: saved?.diet ?? null, likes: saved?.likes ?? '', dislikes: saved?.dislikes ?? '',
    allergies: saved?.allergies ?? '', excluded: saved?.excluded ?? '',
  }))
  const [notice, setNotice] = useState('')
  function save(next: typeof value) {
    void kitchen.write(store => store.saveTastes({ kind: 'tastes', ...next })).then(done => setNotice(done ? 'Gustos guardados.' : ''))
  }
  return (
    <form className="space-y-3" noValidate aria-label="Gustos y alergias" onSubmit={event => { event.preventDefault(); save(value) }}>
      <label className="profile-field">Tipo de alimentación
        <select value={value.diet ?? ''} onChange={event => {
          const next = { ...value, diet: event.target.value ? dietTypeSchema.parse(event.target.value) : null }
          setValue(next)
          save(next)
        }}>
          <option value="">Sin indicar</option>
          {Object.entries(diets).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>
      {texts.map(([key, label]) => (
        <label className="profile-field" key={key}>{label}
          <textarea rows={2} maxLength={1000} value={value[key]} placeholder="Separa con comas"
            onChange={event => { setNotice(''); setValue({ ...value, [key]: event.target.value }) }}
            onBlur={() => { if (value[key] !== (saved?.[key] ?? '')) save(value) }} />
        </label>
      ))}
      <SecondaryButton type="submit" disabled={kitchen.busy}>Guardar gustos</SecondaryButton>
      {notice && <p role="status">{notice}</p>}
      <p className="text-muted">El plan te avisa si una comida nombra algo de tus alergias o de lo que no comes.
        Solo compara palabras: revisa siempre los ingredientes y las etiquetas.</p>
    </form>
  )
}
