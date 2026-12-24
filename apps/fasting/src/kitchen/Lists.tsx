import { useState } from 'react'
import { PrimaryButton, SecondaryButton } from '../../../../packages/shared-ui/components'
import { places, type KitchenOf } from '../data/schemas/kitchen'
import { plain } from '../domain/journal/known-meals'
import type { Kitchen } from './useKitchen'

const placeLabels: Record<typeof places[number], string> = { pantry: 'Despensa', fridge: 'Nevera', freezer: 'Congelador' }

function AddForm({ label, submit, busy, extra }: {
  label: string; busy: boolean; extra?: React.ReactNode
  submit: (name: string, quantity: string) => Promise<boolean>
}) {
  const [name, setName] = useState('')
  const [quantity, setQuantity] = useState('')
  return (
    <form className="space-y-3" noValidate aria-label={label} onSubmit={event => {
      event.preventDefault()
      void submit(name, quantity).then(done => { if (done) { setName(''); setQuantity('') } })
    }}>
      <label className="profile-field">Producto
        <input maxLength={80} value={name} onChange={event => setName(event.target.value)} />
      </label>
      <label className="profile-field">Cantidad (opcional)
        <input maxLength={40} value={quantity} onChange={event => setQuantity(event.target.value)} />
      </label>
      {extra}
      <PrimaryButton type="submit" disabled={busy || !name.trim()}>Añadir</PrimaryButton>
    </form>
  )
}

export function Shopping({ kitchen }: { kitchen: Kitchen }) {
  const rows = kitchen.records!.filter(row => row.kind === 'shopping')
  const bought = rows.filter(row => row.done).length
  return (
    <div className="space-y-3">
      <AddForm label="Añadir a la lista" busy={kitchen.busy}
        submit={(name, quantity) => kitchen.write(store => store.save({ kind: 'shopping', name, quantity, done: false }))} />
      {rows.length === 0 ? <p>La lista está vacía.</p> : (
        <ul className="blocks" aria-label="Lista de compras">
          {rows.map(row => (
            <li key={row.id} className="list-row">
              <label className="choice">
                {/* Uncontrolled so the tick shows at once; a new revision redraws it with what was stored. */}
                <input type="checkbox" key={row.revision} defaultChecked={row.done} disabled={kitchen.busy}
                  onChange={() => void kitchen.write(store => store.save({ ...fields(row), done: !row.done }, row))} />
                <span className={row.done ? 'bought' : undefined}>{row.name}{row.quantity && ` · ${row.quantity}`}</span>
              </label>
              <SecondaryButton disabled={kitchen.busy} aria-label={`Quitar ${row.name}`}
                onClick={() => void kitchen.write(store => store.remove(row))}>Quitar</SecondaryButton>
            </li>
          ))}
        </ul>
      )}
      {bought > 0 && <PrimaryButton disabled={kitchen.busy} onClick={() => void kitchen.write(store => store.store())}>
        Guardar lo comprado en la despensa ({bought})
      </PrimaryButton>}
    </div>
  )
}

const fields = <T extends { id: string; revision: number; createdAt: string; updatedAt: string }>(
  { id: _id, revision: _revision, createdAt: _created, updatedAt: _updated, ...rest }: T) => rest

export function Pantry({ kitchen }: { kitchen: Kitchen }) {
  const [place, setPlace] = useState<typeof places[number]>('pantry')
  const rows = kitchen.records!.filter(row => row.kind === 'pantry')
  const listed = new Set(kitchen.records!.flatMap(row => row.kind === 'shopping' ? [plain(row.name)] : []))

  async function finished(row: KitchenOf<'pantry'>) {
    if (!listed.has(plain(row.name))) {
      if (!await kitchen.write(store => store.save({ kind: 'shopping', name: row.name, quantity: '', done: false }))) return
    }
    await kitchen.write(store => store.remove(row))
  }

  return (
    <div className="space-y-3">
      <AddForm label="Añadir a la despensa" busy={kitchen.busy}
        submit={(name, quantity) => kitchen.write(store => store.save({ kind: 'pantry', name, quantity, place }))}
        extra={(
          <label className="profile-field">Dónde está
            <select value={place} onChange={event => setPlace(event.target.value as typeof place)}>
              {places.map(key => <option key={key} value={key}>{placeLabels[key]}</option>)}
            </select>
          </label>
        )} />
      {rows.length === 0 && <p>Anota lo que tienes en casa. No hace falta la cantidad.</p>}
      {places.map(key => {
        const here = rows.filter(row => row.place === key)
        return here.length === 0 ? null : (
          <div key={key} className="space-y-2">
            <h3>{placeLabels[key]}</h3>
            <ul className="blocks" aria-label={placeLabels[key]}>
              {here.map(row => (
                <li key={row.id} className="list-row">
                  <span>{row.name}{row.quantity && ` · ${row.quantity}`}</span>
                  <span className="flex flex-wrap gap-2">
                    <SecondaryButton disabled={kitchen.busy} aria-label={`Se acabó ${row.name}`}
                      onClick={() => void finished(row)}>Se acabó</SecondaryButton>
                    <SecondaryButton disabled={kitchen.busy} aria-label={`Quitar ${row.name}`}
                      onClick={() => void kitchen.write(store => store.remove(row))}>Quitar</SecondaryButton>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )
      })}
      {rows.length > 0 && <p className="text-muted">«Se acabó» lo pasa a la lista de compras.</p>}
    </div>
  )
}
