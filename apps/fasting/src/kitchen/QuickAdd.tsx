import { useState } from 'react'
import { PrimaryButton, SecondaryButton } from '../../../../packages/shared-ui/components'
import { places } from '../data/schemas/kitchen'
import { plain } from '../domain/journal/known-meals'
import { products } from '../domain/kitchen/phrases'
import { Section } from '../journal/EntryList'
import { compressPhoto, loadCamera, readPantry } from '../journal/meal-camera'
import type { Kitchen } from './useKitchen'
import { placeLabels } from './places'

type Found = { name: string; quantity: string; place: typeof places[number]; keep: boolean; known: boolean }

/** Several products at once, by dictation or from a photo. Nothing is saved without review. */
export function QuickAdd({ kitchen }: { kitchen: Kitchen }) {
  const [text, setText] = useState('')
  const [image, setImage] = useState('')
  const [found, setFound] = useState<Found[]>([])
  const [working, setWorking] = useState(false)
  const [notice, setNotice] = useState('')
  const [problem, setProblem] = useState('')
  const config = loadCamera()
  const have = new Set(kitchen.records!.flatMap(row => row.kind === 'pantry' ? [plain(row.name)] : []))

  function review(rows: { name: string; quantity: string; place?: typeof places[number] }[], note = '') {
    setFound(rows.map(row => {
      const known = have.has(plain(row.name))
      return { place: 'pantry', ...row, known, keep: !known }
    }))
    setNotice(rows.length ? note : note || 'No encontré productos.')
    setProblem('')
  }

  async function pick(file: File | undefined) {
    if (!file) return
    setProblem('')
    try {
      setImage(await compressPhoto(file))
    } catch {
      setProblem('No se pudo leer esa imagen.')
    }
  }

  async function send() {
    if (working) return
    setWorking(true)
    setProblem('')
    try {
      const reading = await readPantry(config!, { image })
      review(reading.items, reading.note)
      setImage('')
    } catch (error) {
      setProblem((error as Error).message)
    }
    setWorking(false)
  }

  async function save() {
    const rows = found.filter(row => row.keep && row.name.trim())
    const done = await kitchen.write(async store => {
      for (const { name, quantity, place } of rows) await store.save({ kind: 'pantry', name, quantity, place })
    })
    if (!done) return
    setFound([])
    setText('')
    setNotice(`${rows.length} en la despensa.`)
  }

  const change = (index: number, fields: Partial<Found>) => setFound(found.map((row, at) => at === index ? { ...row, ...fields } : row))

  return (
    <Section title="Añadir varios a la vez">{() => (
      <div className="space-y-3">
        <label className="profile-field">Dicta o escribe
          <textarea rows={3} maxLength={1000} value={text} onChange={event => setText(event.target.value)} />
        </label>
        <p className="text-muted">Toca el micrófono del teclado y di, por ejemplo: «dos huevos, leche y un kilo de arroz».</p>
        <SecondaryButton disabled={!text.trim()} onClick={() => review(products(text))}>Revisar la lista</SecondaryButton>
        {config ? (
          <label className="profile-field">Foto de la nevera o la despensa
            <input type="file" accept="image/*" disabled={working}
              onChange={event => { void pick(event.target.files?.[0]); event.target.value = '' }} />
          </label>
        ) : <p className="text-muted">Para usar una foto, activa primero la cámara: usa el mismo servidor.</p>}
        {image && (
          <>
            <img className="menu-page" src={image} alt="Foto de lo que hay en casa" />
            <p className="text-muted">La foto se enviará a tu servidor y a OpenAI, que puede conservarla hasta 30 días
              para detectar abusos. No incluyas personas ni documentos.</p>
            <div className="flex flex-wrap gap-2">
              <PrimaryButton disabled={working} onClick={() => void send()}>{working ? 'Leyendo…' : 'Enviar foto'}</PrimaryButton>
              <SecondaryButton disabled={working} onClick={() => setImage('')}>Descartar</SecondaryButton>
            </div>
          </>
        )}
        {found.length > 0 && (
          <>
            <ul className="blocks" aria-label="Productos por revisar">
              {found.map((row, index) => (
                <li key={index} className="space-y-2">
                  <label className="choice">
                    <input type="checkbox" checked={row.keep} onChange={() => change(index, { keep: !row.keep })} />
                    <span>{row.name}{row.quantity && ` · ${row.quantity}`}{row.known && ' (ya la tienes)'}</span>
                  </label>
                  <label className="profile-field">Dónde está {row.name}
                    <select value={row.place} onChange={event => change(index, { place: event.target.value as Found['place'] })}>
                      {places.map(key => <option key={key} value={key}>{placeLabels[key]}</option>)}
                    </select>
                  </label>
                </li>
              ))}
            </ul>
            <PrimaryButton disabled={kitchen.busy || !found.some(row => row.keep)} onClick={() => void save()}>
              Guardar {found.filter(row => row.keep).length} en la despensa
            </PrimaryButton>
          </>
        )}
        {notice && <p role="status">{notice}</p>}
        {problem && <p role="alert">{problem}</p>}
      </div>
    )}</Section>
  )
}
