import { useEffect, useRef, useState, type ReactNode } from 'react'
import { PrimaryButton, SecondaryButton } from '../../../../packages/shared-ui/components'
import type { EntryOf, JournalDraft, JournalInput, JournalKind } from '../data/schemas/journal'
import { fromLocalInput, toLocalInput } from '../domain/fasting/timer'
import type { Journal } from './useJournal'

export type Values = Record<string, string>
export type Field = { name: string; label: string } & (
  | { type: 'select'; options: readonly (readonly [string, string])[] }
  | { type: 'checks'; options: readonly (readonly [string, string])[] }
  | { type: 'number' | 'text' | 'textarea' | 'datetime' }
)

export type EntryForm<K extends JournalKind> = {
  kind: K
  name: string
  fields: readonly Field[]
  blank: Values
  /** Label of the record's own instant. */
  atLabel?: string
  /** Values that stop being true when a field is typed again. */
  adjust?: (name: string, values: Values) => Values
  /** Help inside the form. `fill` changes several values at once. */
  assist?: (values: Values, fill: (changes: Values) => void) => ReactNode
  toValues: (entry: EntryOf<K>) => Values
  /** Fields of the record besides kind, instant and notes. */
  toFields: (values: Values) => Record<string, unknown>
}

export const text = (value: string | undefined) => value?.trim() || null
export const number = (value: string | undefined) => value?.trim() ? Number(value) : null
export const list = (value: string | undefined) => value ? value.split(',') : []

const dateTime = new Intl.DateTimeFormat('es-CO', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
export const formatInstant = (value: string) => dateTime.format(new Date(value))

function Control({ field, value, onChange }: { field: Field; value: string; onChange: (value: string) => void }) {
  if (field.type === 'checks') {
    const chosen = list(value)
    return (
      <fieldset className="profile-options">
        <legend>{field.label}</legend>
        <div className="flex flex-wrap gap-2">
          {field.options.map(([key, label]) => (
            <label className="choice" key={key}>
              <input type="checkbox" checked={chosen.includes(key)} onChange={event => onChange(
                (event.target.checked ? [...chosen, key] : chosen.filter(item => item !== key)).join(','))} />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
    )
  }
  return (
    <label className="profile-field">{field.label}
      {field.type === 'select' ? (
        <select value={value} onChange={event => onChange(event.target.value)}>
          {field.options.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      ) : field.type === 'textarea' ? (
        <textarea rows={2} maxLength={4000} value={value} onChange={event => onChange(event.target.value)} />
      ) : field.type === 'datetime' ? (
        <input type="datetime-local" value={value} onChange={event => onChange(event.target.value)} />
      ) : field.type === 'number' ? (
        <input type="number" inputMode="decimal" step="any" value={value} onChange={event => onChange(event.target.value)} />
      ) : (
        <input maxLength={120} value={value} onChange={event => onChange(event.target.value)} />
      )}
    </label>
  )
}

/** A closed section whose content only exists while it is open. */
export function Section({ title, children }: { title: string; children: () => ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <details className="disclosure" onToggle={event => setOpen(event.currentTarget.open)}>
      <summary><span>{title}</span></summary>
      {open && <div className="space-y-3">{children()}</div>}
    </details>
  )
}

/** Add, edit and delete records of one kind. The open form is kept as a local draft. */
type Grouping<K extends JournalKind> = {
  key: (entry: EntryOf<K>) => string
  summarize: (entries: EntryOf<K>[]) => ReactNode
}

/** Repeated records shown as one line; the individual ones appear on demand. */
function Group({ summary, children }: { summary: ReactNode; children: () => ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <details className="disclosure" onToggle={event => setOpen(event.currentTarget.open)}>
      <summary>{summary}</summary>
      {open && <ol className="fast-history">{children()}</ol>}
    </details>
  )
}

export function EntryList<K extends JournalKind>({ form, journal, rows, summarize, addLabel, empty, group, children, scope, extra }: {
  form: EntryForm<K>; journal: Journal; rows: EntryOf<K>[]
  summarize: (entry: EntryOf<K>) => ReactNode; addLabel: string; empty: string
  group?: Grouping<K>
  /** Extra sections that list other records with the same actions and share this form. */
  children?: (list: (rows: EntryOf<K>[], empty: string) => ReactNode) => ReactNode
  /** Fixed values for records of this list. Its form only opens for drafts that carry them. */
  scope?: Values
  /** Shown under each record. */
  extra?: (entry: EntryOf<K>) => ReactNode
}) {
  const pending = journal.data!.drafts.find(row => row.kind === form.kind)
  const elsewhere = !!pending && Object.entries(scope ?? {}).some(([key, value]) => pending.values[key] !== value)
  const draft = elsewhere ? null : pending ?? null
  const [adding, setAdding] = useState(false)
  const [problem, setProblem] = useState('')
  const [deleting, setDeleting] = useState<EntryOf<K> | null>(null)
  const [count, setCount] = useState(5)
  const open = adding || draft !== null
  const formRef = useRef<HTMLFormElement>(null)
  // Editing can start from a section further down than the form.
  const editingId = draft?.entryId
  useEffect(() => { if (editingId) formRef.current?.scrollIntoView({ block: 'nearest' }) }, [editingId])
  // Opening a form does not create a draft; the first change does.
  const [initialAt, setInitialAt] = useState('')
  const all = journal.data!.entries.filter(row => row.kind === form.kind) as EntryOf<K>[]
  const edited = draft?.entryId ? all.find(row => row.id === draft.entryId) : undefined
  const values = draft?.values ?? { ...form.blank, ...scope, at: initialAt, notes: '' }

  function change(name: string, value: string) {
    const next = { ...values, [name]: value }
    keep(form.adjust?.(name, next) ?? next)
  }
  function keep(next: Values) {
    setProblem('')
    journal.keepDraft({
      kind: form.kind as JournalDraft['kind'], entryId: draft?.entryId ?? null, revision: draft?.revision ?? null, values: next,
    })
  }
  function close() {
    setAdding(false)
    setProblem('')
    journal.dropDraft(form.kind as JournalDraft['kind'])
  }
  async function save() {
    const at = fromLocalInput(values.at ?? '', edited?.at ?? null)
    if (!Number.isFinite(at)) { setProblem('Indica una fecha y hora completas.'); return }
    const input = {
      ...form.toFields(values), kind: form.kind, at: new Date(at).toISOString(), notes: text(values.notes),
    } as JournalInput
    const editing = draft?.entryId ? { id: draft.entryId, revision: draft.revision! } : null
    if (await journal.write(store => store.save(input, editing), 'Guardado en este dispositivo.')) setAdding(false)
  }

  const item = (row: EntryOf<K>) => (
    <li key={row.id} className="space-y-2">
      <div>
        <div>{summarize(row)}</div>
        <p className="text-muted">{formatInstant(row.at)}</p>
        {row.notes && <p>{row.notes}</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        <SecondaryButton disabled={journal.busy || open} aria-label={`Editar ${form.name} del ${formatInstant(row.at)}`}
          onClick={() => journal.keepDraft({
            kind: form.kind as JournalDraft['kind'], entryId: row.id, revision: row.revision,
            values: { ...form.toValues(row), at: toLocalInput(row.at), notes: row.notes ?? '' },
          })}>Editar</SecondaryButton>
        <SecondaryButton disabled={journal.busy} aria-label={`Borrar ${form.name} del ${formatInstant(row.at)}`}
          onClick={() => setDeleting(row)}>Borrar</SecondaryButton>
      </div>
      {extra?.(row)}
    </li>
  )

  function renderRows(shown: EntryOf<K>[], none: string) {
    if (shown.length === 0) return none ? <p>{none}</p> : null
    if (!group) {
      return <ol className="fast-history" aria-label={`Registros: ${form.name}`}>{shown.slice(0, count).map(item)}</ol>
    }
    const groups = new Map<string, EntryOf<K>[]>()
    for (const row of shown) groups.set(group.key(row), [...groups.get(group.key(row)) ?? [], row])
    return [...groups].map(([key, members]) => (
      <Group key={key} summary={group.summarize(members)}>{() => members.map(item)}</Group>
    ))
  }

  return (
    <div className="space-y-3">
      {!open && (
        <PrimaryButton disabled={journal.busy || elsewhere} onClick={() => { setInitialAt(toLocalInput(new Date().toISOString())); setAdding(true) }}>
          {addLabel}
        </PrimaryButton>
      )}
      {!open && elsewhere && <p className="text-muted">Primero guarda o descarta el registro de {form.name} que tienes a medias.</p>}
      {open && (
        <form ref={formRef} className="space-y-3" noValidate aria-label={form.name} onSubmit={event => { event.preventDefault(); void save() }}>
          <fieldset className="space-y-3" disabled={journal.busy}>
            <p className="font-medium">{draft?.entryId ? 'Editar registro' : 'Nuevo registro'}</p>
            {form.fields.map(field => (
              <Control key={field.name} field={field} value={values[field.name] ?? ''} onChange={value => change(field.name, value)} />
            ))}
            {form.assist?.(values, changes => keep({ ...values, ...changes }))}
            <label className="profile-field">{form.atLabel ?? 'Fecha y hora'}
              <input type="datetime-local" value={values.at ?? ''} max={toLocalInput(new Date().toISOString())}
                onChange={event => change('at', event.target.value)} />
            </label>
            <Control field={{ name: 'notes', label: 'Notas (opcional)', type: 'textarea' }} value={values.notes ?? ''}
              onChange={value => change('notes', value)} />
            {problem && <p role="alert">{problem}</p>}
            {draft && <p className="text-muted">{journal.storing ? 'Guardando borrador…' : 'Borrador guardado en este dispositivo.'}</p>}
            <div className="flex flex-wrap gap-2">
              <PrimaryButton type="submit">Guardar</PrimaryButton>
              <SecondaryButton onClick={close}>Descartar</SecondaryButton>
            </div>
          </fieldset>
        </form>
      )}
      {renderRows(rows, empty)}
      {!group && rows.length > count && <SecondaryButton onClick={() => setCount(count + 10)}>Ver más</SecondaryButton>}
      {children?.(renderRows)}
      {deleting && <ConfirmDialog title="¿Borrar este registro?"
        detail={`Registro del ${formatInstant(deleting.at)} · No se podrá recuperar.`}
        keepLabel="Conservar" confirmLabel="Sí, borrar" keep={() => setDeleting(null)} confirm={() => {
          const row = deleting
          setDeleting(null)
          void journal.write(store => store.remove({ id: row.id, revision: row.revision }), 'Registro borrado.')
        }} />}
    </div>
  )
}

export function ConfirmDialog({ title, detail, keepLabel, confirmLabel, keep, confirm }: {
  title: string; detail: string; keepLabel: string; confirmLabel: string; keep: () => void; confirm: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])
  return (
    <dialog ref={dialog} className="change-dialog space-y-4" aria-labelledby="confirm-title"
      onCancel={event => { event.preventDefault(); keep() }}>
      <h2 id="confirm-title">{title}</h2>
      <p>{detail}</p>
      <div className="flex flex-wrap gap-2">
        <SecondaryButton autoFocus onClick={keep}>{keepLabel}</SecondaryButton>
        <PrimaryButton onClick={confirm}>{confirmLabel}</PrimaryButton>
      </div>
    </dialog>
  )
}
