import { useEffect, useRef, useState, type MouseEventHandler } from 'react'
import { EmptyState, GlassCard, PrimaryButton, SecondaryButton } from '../../../../packages/shared-ui/components'
import type { PendingChanges } from '../changes/pending-changes'
import { DomainError } from '../data/errors/domain-error'
import type { FastSession } from '../data/schemas/fast-session'
import type { FastingPreference } from '../data/schemas/fasting'
import type { AppearancePreference } from '../data/schemas/preferences'
import { openFastingPreview, type FastingPreview, type FastingState } from '../domain/fasting/preview'
import { clockLabel, fastingProgress, spanLabel, startProblem, toLocalInput } from '../domain/fasting/timer'
import { describeFastingWindow, durationLabel, durations } from '../domain/fasting/window'
import { defaultAppearance, openProfilePreview, type ProfilePreview } from '../domain/profile/preview'
import { profilePaths } from '../shell-paths'

type Props = {
  register: (changes: PendingChanges | null) => void
  navigate: MouseEventHandler<HTMLAnchorElement>
  applyAppearance: (value: Pick<AppearancePreference, 'theme' | 'motion' | 'transparency'>) => void
}
type Write = (operation: (store: FastingPreview) => Promise<unknown>, done: string) => Promise<boolean>

const dateTime = new Intl.DateTimeFormat('es-CO', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
const formatInstant = (value: string | Date) => dateTime.format(new Date(value))

function message(error: unknown) {
  if (error instanceof DomainError) {
    if (error.code === 'CONFLICT') return 'El ayuno cambió en otra pestaña. Revisa los datos actualizados.'
    if (error.code === 'VALIDATION_ERROR') return 'No se guardó. Revisa la hora de inicio y el reloj del dispositivo.'
    if (error.code === 'QUOTA_EXCEEDED') return 'El dispositivo no tiene espacio para guardar los cambios.'
  }
  return 'El almacenamiento local no está disponible. Vuelve a intentarlo.'
}

/** Re-renders each second. Time itself always comes from the clock, never from counting ticks. */
function useNow() {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const tick = () => setNow(Date.now())
    const timer = setInterval(tick, 1000)
    document.addEventListener('visibilitychange', tick)
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', tick) }
  }, [])
  return now
}

function DurationSelect({ value, onChange }: { value: number | null; onChange: (minutes: number) => void }) {
  return (
    <label className="profile-field">Duración orientativa
      <select value={value ?? ''} onChange={event => onChange(Number(event.target.value))}>
        {value === null && <option value="">Elige una duración</option>}
        {durations.map(minutes => <option key={minutes} value={minutes}>{durationLabel(minutes)}</option>)}
      </select>
    </label>
  )
}

function CancelDialog({ keep, cancel }: { keep: () => void; cancel: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])
  return (
    <dialog ref={dialog} className="change-dialog space-y-4" aria-labelledby="cancel-title"
      onCancel={event => { event.preventDefault(); keep() }}>
      <h2 id="cancel-title">¿Cancelar este ayuno?</h2>
      <p>Se descartará y no aparecerá en el historial.</p>
      <div className="flex flex-wrap gap-2">
        <SecondaryButton autoFocus onClick={keep}>Seguir con el ayuno</SecondaryButton>
        <PrimaryButton onClick={cancel}>Sí, cancelar ayuno</PrimaryButton>
      </div>
    </dialog>
  )
}

function ActiveFast({ session, previousEnd, busy, write, register }: {
  session: FastSession; previousEnd: string | null; busy: boolean; write: Write; register: Props['register']
}) {
  const now = useNow()
  const { elapsed, remaining, ratio, plannedEnd } = fastingProgress(session, now)
  const percent = Math.floor(ratio * 100)
  const saved = toLocalInput(session.startedAt)
  const [start, setStart] = useState<string | null>(null)
  const [problem, setProblem] = useState('')
  const [confirming, setConfirming] = useState(false)
  const dirty = start !== null && start !== saved

  async function saveStart() {
    const value = new Date(start ?? '').getTime()
    const found = startProblem(value, Date.now(), previousEnd)
    setProblem(found ?? '')
    if (found) return false
    const done = await write(store => store.correctStart(session.id, session.revision, value), 'Hora de inicio corregida.')
    if (done) setStart(null)
    return done
  }

  const saveRef = useRef(saveStart)
  useEffect(() => { saveRef.current = saveStart })
  useEffect(() => {
    register(dirty ? {
      hasChanges: () => true,
      async save() { if (!await saveRef.current()) throw new DomainError('VALIDATION_ERROR') },
      discard() { setStart(null); setProblem('') },
    } : null)
    return () => register(null)
  }, [dirty, register])

  return (
    <GlassCard className="space-y-4" aria-labelledby="fast-heading">
      <h2 id="fast-heading">Ayuno en curso</h2>
      <div className="fast-ring">
        <svg viewBox="0 0 120 120" role="progressbar" aria-label="Progreso hacia la duración orientativa"
          aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
          <circle cx="60" cy="60" r="55" />
          <circle cx="60" cy="60" r="55" pathLength="100" strokeDasharray={`${ratio * 100} 100`} />
        </svg>
        <div>
          <p className="fast-clock" role="timer" aria-label="Tiempo transcurrido">{clockLabel(elapsed)}</p>
          <p className="text-muted">transcurrido · {percent}%</p>
        </div>
      </div>
      <dl className="fast-facts">
        <div><dt>Restante</dt><dd>{clockLabel(remaining, 'ceil')}</dd></div>
        <div><dt>Inicio</dt><dd>{formatInstant(session.startedAt)}</dd></div>
        <div><dt>Fin previsto</dt><dd>{formatInstant(plannedEnd)}</dd></div>
      </dl>
      {remaining === 0 && <p>Alcanzaste la duración orientativa. Puedes finalizar cuando quieras.</p>}
      {elapsed >= 86_400_000 && <p>Ha pasado más de un día desde el inicio. Si olvidaste finalizarlo, puedes cancelarlo.</p>}
      <fieldset className="space-y-4" disabled={busy}>
        <div className="flex flex-wrap gap-2">
          <PrimaryButton disabled={dirty}
            onClick={() => void write(store => store.finish(session.id, session.revision), 'Ayuno guardado en el historial.')}>
            Finalizar ayuno
          </PrimaryButton>
          {start === null && <SecondaryButton onClick={() => setStart(saved)}>Corregir inicio</SecondaryButton>}
          <SecondaryButton onClick={() => setConfirming(true)}>Cancelar ayuno</SecondaryButton>
        </div>
        {start !== null && (
          <form className="space-y-3" noValidate onSubmit={event => { event.preventDefault(); void saveStart() }}>
            <label className="profile-field">Inicio del ayuno
              <input type="datetime-local" value={start} max={toLocalInput(new Date(now).toISOString())}
                onChange={event => { setStart(event.target.value); setProblem('') }} />
            </label>
            {problem && <p role="alert">{problem}</p>}
            <div className="flex flex-wrap gap-2">
              <PrimaryButton type="submit" disabled={!dirty}>Guardar inicio</PrimaryButton>
              <SecondaryButton onClick={() => { setStart(null); setProblem('') }}>Descartar corrección</SecondaryButton>
            </div>
          </form>
        )}
        <DurationSelect value={session.targetMinutes}
          onChange={minutes => void write(store => store.setTarget(session.id, session.revision, minutes), 'Duración actualizada.')} />
      </fieldset>
      {confirming && <CancelDialog keep={() => setConfirming(false)} cancel={() => {
        setConfirming(false)
        void write(store => store.cancel(session.id, session.revision), 'Ayuno cancelado.')
      }} />}
    </GlassCard>
  )
}

function IdleFast({ preference, busy, write, navigate }: {
  preference: FastingPreference | null; busy: boolean; write: Write; navigate: Props['navigate']
}) {
  const [chosen, setChosen] = useState<number | null>(null)
  const settings = <a className="button button-secondary" href={profilePaths.fasting} onClick={navigate}>Ayuno y horarios</a>
  if (preference?.mode === 'disabled') {
    return (
      <GlassCard className="space-y-3">
        <EmptyState title="Ayuno desactivado" action={settings}>Puedes activarlo en tu perfil cuando quieras.</EmptyState>
      </GlassCard>
    )
  }
  const minutes = chosen ?? preference?.fastingMinutes ?? null
  const usual = preference?.mode === 'habitual' ? describeFastingWindow(preference)?.usualEnd : null
  return (
    <GlassCard className="space-y-4" aria-labelledby="fast-heading">
      <h2 id="fast-heading">Sin ayuno en curso</h2>
      <p>La duración es orientativa y puedes finalizar en cualquier momento.</p>
      {usual && <p>Tu horario habitual: de {preference!.usualStartTime} a {usual.time}{usual.nextDay && ' del día siguiente'}.</p>}
      <fieldset className="space-y-4" disabled={busy}>
        <DurationSelect value={minutes} onChange={setChosen} />
        <div className="flex flex-wrap gap-2">
          <PrimaryButton disabled={minutes === null}
            onClick={() => void write(store => store.start(minutes!), 'Ayuno iniciado.')}>
            Iniciar ayuno
          </PrimaryButton>
          {settings}
        </div>
      </fieldset>
    </GlassCard>
  )
}

function History({ rows }: { rows: FastSession[] }) {
  const [count, setCount] = useState(10)
  return (
    <GlassCard className="space-y-3" aria-labelledby="history-heading">
      <h2 id="history-heading">Historial de ayunos</h2>
      {rows.length === 0 ? <p>Aquí aparecerán los ayunos que finalices.</p> : (
        <ol className="fast-history" aria-labelledby="history-heading">
          {rows.slice(0, count).map(row => (
            <li key={row.id}>
              <p className="font-medium">{spanLabel(row.startedAt, row.endedAt!)}</p>
              <p>{formatInstant(row.startedAt)} → {formatInstant(row.endedAt!)}</p>
              <p className="text-muted">Orientativo: {durationLabel(row.targetMinutes)}</p>
            </li>
          ))}
        </ol>
      )}
      {rows.length > count && <SecondaryButton onClick={() => setCount(count + 10)}>Ver más</SecondaryButton>}
    </GlassCard>
  )
}

export default function TodayRoute({ register, navigate, applyAppearance }: Props) {
  const [store, setStore] = useState<FastingPreview | null>(null)
  const [state, setState] = useState<FastingState | null>(null)
  // undefined: not read yet. null: the profile has no saved configuration.
  const [preference, setPreference] = useState<FastingPreference | null | undefined>(undefined)
  const [error, setError] = useState('')
  const [profileError, setProfileError] = useState(false)
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const busyRef = useRef(false)

  useEffect(() => {
    let live = true
    let sessions: FastingPreview | undefined
    let profile: ProfilePreview | undefined

    async function refresh() {
      try {
        const next = await sessions!.read()
        if (live) { setState(next); setError('') }
      } catch (error) {
        if (live) setError(message(error))
      }
      try {
        profile ??= await openProfilePreview()
        if (!live) { profile.close(); return }
        const [fasting, appearance] = await Promise.all([profile.fasting(), profile.appearance()])
        if (!live) return
        setPreference(fasting)
        setProfileError(false)
        applyAppearance(appearance ?? defaultAppearance)
      } catch {
        // The timer keeps working without the profile configuration.
        if (live) { setPreference(null); setProfileError(true) }
      }
    }
    const visible = () => { if (sessions && document.visibilityState === 'visible') void refresh() }

    void openFastingPreview().then(async opened => {
      if (!live) { opened.close(); return }
      sessions = opened
      setStore(opened)
      await refresh()
    }).catch(error => { if (live) setError(message(error)) })
    document.addEventListener('visibilitychange', visible)
    return () => {
      live = false
      document.removeEventListener('visibilitychange', visible)
      sessions?.close()
      profile?.close()
    }
  }, [applyAppearance, attempt])

  const write: Write = async (operation, done) => {
    if (!store || busyRef.current) return false
    busyRef.current = true
    setBusy(true)
    setNotice('')
    setError('')
    let failure = ''
    try {
      await operation(store)
    } catch (error) {
      failure = message(error)
    }
    try {
      setState(await store.read())
    } catch (error) {
      failure ||= message(error)
    }
    setError(failure)
    if (!failure) setNotice(done)
    setBusy(false)
    busyRef.current = false
    return !failure
  }

  const ready = state !== null && preference !== undefined
  return (
    <>
      <p className="text-muted">Muestra local. Usa solo datos ficticios.</p>
      {error && <p role="alert">{error}</p>}
      {profileError && <p role="alert">No se pudo leer la configuración del perfil.</p>}
      <p role="status">{notice}</p>
      {!ready && <GlassCard>
        {error ? <SecondaryButton onClick={() => { setError(''); setAttempt(attempt + 1) }}>Volver a intentar</SecondaryButton>
          : <p>Abriendo el ayuno…</p>}
      </GlassCard>}
      {ready && (
        <>
          {state.active
            ? <ActiveFast key={state.active.id} session={state.active} previousEnd={state.history[0]?.endedAt ?? null}
                busy={busy} write={write} register={register} />
            : <IdleFast preference={preference} busy={busy} write={write} navigate={navigate} />}
          <History rows={state.history} />
        </>
      )}
    </>
  )
}
