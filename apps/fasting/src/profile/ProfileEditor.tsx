import { profilePaths } from '../shell-paths'
import { useEffect, useLayoutEffect, useRef, useState, type MouseEventHandler, type ReactNode } from 'react'
import { GlassCard, PrimaryButton, SecondaryButton } from '../../../../packages/shared-ui/components'
import type { PendingChanges } from '../changes/pending-changes'
import { DomainError } from '../data/errors/domain-error'
import { fastingPreferenceSchema } from '../data/schemas/fasting'
import { profileSchema } from '../data/schemas/health'
import { validate } from '../data/schemas/primitives'
import { describeFastingWindow } from '../domain/fasting/window'
import { civilDateInTimezone } from '../domain/profile/civil-age'
import { defaultFasting, type PreviewEditor } from '../domain/profile/preview'

type EditorNavigation = {
  register: (changes: PendingChanges | null) => void
  navigate: MouseEventHandler<HTMLAnchorElement>
  refresh: (notice: string) => void
}

export function storageMessage(error: unknown) {
  if (error instanceof DomainError) {
    if (error.code === 'CONFLICT') return 'El registro cambió en otra pestaña. Vuelve a abrir esta pantalla para revisar los cambios.'
    if (error.code === 'VALIDATION_ERROR') return 'Revisa los campos antes de guardar.'
    if (error.code === 'QUOTA_EXCEEDED') return 'El dispositivo no tiene espacio para guardar los cambios.'
  }
  return 'El almacenamiento local no está disponible. Vuelve a intentarlo.'
}

function Editor<T, P>({
  initial, recovered, conflict, bindBackground, encode, edit, save, discard, register, navigate, refresh, children,
}: EditorNavigation & {
  initial: T; recovered: boolean; conflict: boolean
  bindBackground: (document: Document) => () => void
  encode: (value: T, complete: boolean) => P
  edit: (payload: P) => void; save: () => Promise<void>; discard: () => Promise<void>
  children: (value: T, update: (next: T) => void) => ReactNode
}) {
  const [value, setValue] = useState(initial)
  const [dirty, setDirty] = useState(recovered)
  const dirtyRef = useRef(recovered)
  const busyRef = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => bindBackground(document), [bindBackground])

  function update(next: T) {
    setValue(next)
    dirtyRef.current = true
    setDirty(true)
    try {
      edit(encode(next, false))
      setError('')
    } catch (error) {
      setError(storageMessage(error))
    }
  }

  async function finish(action: 'save' | 'discard') {
    if (busyRef.current) throw new DomainError('CONFLICT')
    busyRef.current = true
    setBusy(true)
    setError('')
    try {
      if (action === 'save') {
        if (dirtyRef.current) {
          edit(encode(value, true))
          await save()
        }
      } else await discard()
      dirtyRef.current = false
      setDirty(false)
      refresh(action === 'save' ? 'Guardado en este dispositivo.' : 'Borrador descartado.')
    } catch (error) {
      setError(storageMessage(error))
      throw error
    } finally {
      setBusy(false)
      busyRef.current = false
    }
  }

  const finishRef = useRef(finish)
  useLayoutEffect(() => { finishRef.current = finish })
  useLayoutEffect(() => {
    register(dirty ? {
      hasChanges: () => dirtyRef.current,
      save: () => finishRef.current('save'), discard: () => finishRef.current('discard'),
    } : null)
    return () => register(null)
  }, [dirty, register])

  return (
    <GlassCard className="space-y-4">
      <form className="space-y-4" noValidate onSubmit={event => {
        event.preventDefault()
        void finish('save').catch(() => { /* Shown in the form. */ })
      }}>
        {conflict ? <p role="alert">El borrador corresponde a una versión anterior. Puedes descartarlo y volver a editar el registro actual.</p> : (
          <fieldset className="space-y-4" disabled={busy}>
            {children(value, update)}
          </fieldset>
        )}
        {error && <p role="alert">{error}</p>}
        {dirty && <p role="status">{recovered ? 'Borrador recuperado.' : 'Cambios pendientes de guardar.'}</p>}
        <div className="flex flex-wrap gap-2">
          {!conflict && <PrimaryButton type="submit" loading={busy} disabled={!dirty}>Guardar</PrimaryButton>}
          {conflict && <SecondaryButton disabled={busy} onClick={() => void finish('discard').catch(() => {})}>Descartar borrador</SecondaryButton>}
          <a href={profilePaths.home} onClick={navigate} className="button button-secondary">{dirty ? 'Cancelar' : 'Volver a Perfil'}</a>
        </div>
      </form>
    </GlassCard>
  )
}

const activity = [
  ['sedentary', 'Sedentaria'], ['light', 'Ligera'], ['moderate', 'Moderada'], ['high', 'Alta'], ['very_high', 'Muy alta'],
] as const

export function PersonalEditor({ model, ...navigation }: EditorNavigation & { model: PreviewEditor<'personal_profile'> }) {
  const { profile, recovered } = model
  const source = { ...profile, ...recovered }
  const initial: { name: string; birth: string; age: string; height: string; activity: string; sex: string } = {
    name: source.displayName ?? '', birth: source.birthDate ?? '', age: String(source.ageYears ?? ''),
    height: String(source.heightCm ?? ''), activity: source.activityLevel ?? '', sex: source.sexForCalculations ?? '',
  }
  const today = civilDateInTimezone(new Date(), profile.timezone)
  return (
    <Editor {...navigation} {...model} recovered={recovered !== null} initial={initial} encode={value => {
      const birthDate = value.birth || null
      const ageYears = birthDate || !value.age.trim() ? null : Number(value.age)
      const updated = validate(profileSchema, {
        ...profile, displayName: value.name.trim() || null, birthDate, ageYears,
        ageRecordedAt: ageYears === null ? null : ageYears === source.ageYears ? source.ageRecordedAt ?? today : today,
        heightCm: value.height.trim() ? Number(value.height) : null, activityLevel: value.activity || null,
        sexForCalculations: value.sex || null,
      })
      const { id: _id, revision: _revision, createdAt: _created, updatedAt: _updated, ...fields } = updated
      return fields
    }}>
      {(value, update) => (
        <>
          <label className="profile-field">Apodo
            <input value={value.name} maxLength={80} onChange={event => update({ ...value, name: event.target.value })}/>
          </label>
          <label className="profile-field">Fecha de nacimiento (opcional)
            <input type="date" max={today} value={value.birth} onChange={event => update({ ...value, birth: event.target.value, age: '' })}/>
          </label>
          {!value.birth && <label className="profile-field">Edad en años (opcional)
            <input type="number" min={0} step={1} value={value.age} onChange={event => update({ ...value, age: event.target.value })}/>
          </label>}
          <label className="profile-field">Estatura en cm (opcional)
            <input type="number" step="any" inputMode="decimal" value={value.height} onChange={event => update({ ...value, height: event.target.value })}/>
          </label>
          <label className="profile-field">Actividad habitual
            <select value={value.activity} onChange={event => update({ ...value, activity: event.target.value })}>
              <option value="">Sin definir</option>
              {activity.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          <label className="profile-field">Sexo para estimaciones (opcional)
            <select value={value.sex} aria-describedby="sex-help" onChange={event => update({ ...value, sex: event.target.value })}>
              <option value="">No declarado</option><option value="female">Femenino</option><option value="male">Masculino</option>
            </select>
          </label>
          <p id="sex-help">Se reserva para estimaciones fisiológicas. Puedes dejarlo sin declarar.</p>
        </>
      )}
    </Editor>
  )
}

const modes = ['disabled', 'flexible', 'habitual'] as const
const durations = Array.from({ length: 13 }, (_, index) => 600 + 30 * index)
const durationLabel = (minutes: number) => `${Math.floor(minutes / 60)} h${minutes % 60 ? ' 30 min' : ''}`

export function FastingEditor({ model, ...navigation }: EditorNavigation & { model: PreviewEditor<'fasting_preferences'> }) {
  const source = { ...defaultFasting, ...model.fasting, ...model.recovered }
  const initial = { mode: source.mode, minutes: String(source.fastingMinutes ?? ''), start: source.usualStartTime ?? '' }
  const timezone = model.profile.timezone

  function preference(value: typeof initial) {
    return fastingPreferenceSchema.safeParse({
      profileId: model.profile.id, createdAt: model.profile.createdAt, updatedAt: model.profile.updatedAt, revision: 1,
      timezone, mode: value.mode, fastingMinutes: value.mode === 'disabled' ? null : Number(value.minutes),
      usualStartTime: value.mode === 'habitual' ? value.start : null,
    })
  }

  return (
    <Editor {...navigation} {...model} recovered={model.recovered !== null} initial={initial} encode={(value, complete) => {
      const result = preference(value)
      if (result.success) {
        const { mode, fastingMinutes, usualStartTime } = result.data
        return { mode, fastingMinutes, usualStartTime, timezone }
      }
      if (complete) throw new DomainError('VALIDATION_ERROR')
      return {
        mode: value.mode, timezone,
        ...(value.minutes ? { fastingMinutes: Number(value.minutes) } : {}),
        ...(value.mode === 'habitual' && value.start ? { usualStartTime: value.start } : {}),
      }
    }}>
      {(value, update) => {
        const result = preference(value)
        const window = result.success ? describeFastingWindow(result.data) : null
        return (
          <>
            <label className="profile-field">Modalidad
              <select value={value.mode} onChange={event => {
                const mode = modes.find(mode => mode === event.target.value)!
                update({ mode, minutes: mode === 'disabled' ? '' : value.minutes, start: mode === 'habitual' ? value.start : '' })
              }}>
                <option value="disabled">Sin ayuno</option><option value="flexible">Flexible</option><option value="habitual">Habitual</option>
              </select>
            </label>
            {value.mode !== 'disabled' && (
              <label className="profile-field">Duración del ayuno
                <select value={value.minutes} onChange={event => update({ ...value, minutes: event.target.value })}>
                  <option value="">Elige una duración</option>
                  {durations.map(minutes => <option key={minutes} value={minutes}>{durationLabel(minutes)}</option>)}
                </select>
              </label>
            )}
            {value.mode === 'habitual' && (
              <label className="profile-field">Hora de inicio habitual
                <input type="time" value={value.start} onChange={event => update({ ...value, start: event.target.value })}/>
              </label>
            )}
            {window && <p>Ventana de alimentación de {durationLabel(window.eatingMinutes)}.
              {window.usualEnd && ` El ayuno terminaría a las ${window.usualEnd.time}${window.usualEnd.nextDay ? ' del día siguiente' : ''}.`}
            </p>}
            <p>Estos ajustes no inician una sesión de ayuno.</p>
          </>
        )
      }}
    </Editor>
  )
}
