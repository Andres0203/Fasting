import { useState } from 'react'
import { SecondaryButton } from '../../../../packages/shared-ui/components'
import { ratings, satieties, type KitchenOf } from '../data/schemas/kitchen'
import { Section } from '../journal/EntryList'
import { dayLabel } from '../journal/PeriodTabs'
import type { Kitchen } from './useKitchen'

const ratingLabels: Record<typeof ratings[number], string> = { liked: 'Me gustó', changes: 'Con cambios', disliked: 'No me gustó' }
const satietyLabels: Record<typeof satieties[number], string> = { hungry: 'Quedé con hambre', right: 'Quedé bien', full: 'Quedé muy lleno' }

function Card({ row, kitchen }: { row: KitchenOf<'cooked'>; kitchen: Kitchen }) {
  const [satiety, setSatiety] = useState(row.satiety ?? '')
  const [minutes, setMinutes] = useState(row.minutes === null ? '' : String(row.minutes))
  const [changes, setChanges] = useState(row.changes)
  const [notice, setNotice] = useState('')
  const { id: _id, revision: _revision, createdAt: _created, updatedAt: _updated, ...fields } = row
  const save = (values: Partial<typeof fields>, done = '') =>
    void kitchen.write(store => store.save({ ...fields, ...values }, row)).then(ok => { if (ok) setNotice(done) })
  return (
    <li className="space-y-2">
      <p className="font-medium">{row.title} · {dayLabel(row.date)}</p>
      <div className="flex flex-wrap gap-2" role="group" aria-label={`Qué tal ${row.title}`}>
        {ratings.map(rating => (
          <SecondaryButton key={rating} aria-pressed={row.rating === rating} disabled={kitchen.busy}
            onClick={() => save({ rating: row.rating === rating ? null : rating })}>{ratingLabels[rating]}</SecondaryButton>
        ))}
      </div>
      <Section title="Más detalles">{() => (
        <form className="space-y-3" noValidate aria-label={`Detalles de ${row.title}`} onSubmit={event => {
          event.preventDefault()
          const time = Math.round(Number(minutes))
          save({
            satiety: satieties.find(value => value === satiety) ?? null,
            minutes: time >= 1 && time <= 600 ? time : null, changes: changes.trim(),
          }, 'Detalles guardados.')
        }}>
          <label className="profile-field">¿Cómo quedaste?
            <select value={satiety} onChange={event => setSatiety(event.target.value)}>
              <option value="">Sin indicar</option>
              {satieties.map(value => <option key={value} value={value}>{satietyLabels[value]}</option>)}
            </select>
          </label>
          <label className="profile-field">Minutos que tardaste
            <input type="number" inputMode="numeric" value={minutes} onChange={event => setMinutes(event.target.value)} />
          </label>
          <label className="profile-field">Qué cambiaste o cambiarías
            <textarea rows={2} maxLength={300} value={changes} onChange={event => setChanges(event.target.value)} />
          </label>
          <div className="flex flex-wrap gap-2">
            <SecondaryButton type="submit" disabled={kitchen.busy}>Guardar detalles</SecondaryButton>
            <SecondaryButton disabled={kitchen.busy} onClick={() => void kitchen.write(store => store.remove(row))}>Quitar de preparadas</SecondaryButton>
          </div>
        </form>
      )}</Section>
      {notice && <p role="status">{notice}</p>}
    </li>
  )
}

/** The latest dishes the person says they cooked. */
export function Cooked({ kitchen }: { kitchen: Kitchen }) {
  const rows = kitchen.records!.filter(row => row.kind === 'cooked')
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt.localeCompare(a.createdAt)).slice(0, 10)
  if (!rows.length) return null
  return (
    <>
      <h3>Preparadas</h3>
      <ul className="blocks" aria-label="Recetas preparadas">
        {rows.map(row => <Card key={row.id} row={row} kitchen={kitchen} />)}
      </ul>
    </>
  )
}
