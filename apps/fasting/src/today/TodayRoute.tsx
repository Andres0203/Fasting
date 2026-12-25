import { CalendarClock, Play, Pencil, Settings2, Square, X, type LucideIcon } from 'lucide-react'
import { useEffect, useRef, useState, type MouseEventHandler, type ReactNode } from 'react'
import { EmptyState, GlassCard, PrimaryButton, SecondaryButton } from '../../../../packages/shared-ui/components'
import type { PendingChanges } from '../changes/pending-changes'
import { DomainError } from '../data/errors/domain-error'
import type { FastDraft, FastSession } from '../data/schemas/fast-session'
import type { FastingPreference } from '../data/schemas/fasting'
import type { AppearancePreference } from '../data/schemas/preferences'
import { openFastingPreview, type FastingPreview, type FastingState } from '../domain/fasting/preview'
import { clockLabel, fastingProgress, fromLocalInput, spanLabel, timesProblem, toLocalInput } from '../domain/fasting/timer'
import { describeFastingWindow, durationLabel, durations } from '../domain/fasting/window'
import { defaultAppearance, openProfilePreview, type ProfilePreview } from '../domain/profile/preview'
import { ConfirmDialog } from '../journal/EntryList'
import { syncReminders } from '../domain/reminders/sync'
import { lastDays, localDay, minutesLabel } from '../domain/journal/summary'
import { DayBars } from '../journal/DayBars'
import { DaySummary } from './DaySummary'
import { profilePaths } from '../shell-paths'

type Props = {
  register: (changes: PendingChanges | null) => void
  navigate: MouseEventHandler<HTMLAnchorElement>
  applyAppearance: (value: Pick<AppearancePreference, 'theme' | 'motion' | 'transparency'>) => void
}
type Write = (operation: (store: FastingPreview) => Promise<unknown>, done: string, finished?: string,
  failed?: (reason: string) => void) => Promise<boolean>

const dateTime = new Intl.DateTimeFormat('es-CO', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
const formatInstant = (value: string | Date) => dateTime.format(new Date(value))

function message(error: unknown) {
  if (error instanceof DomainError) {
    if (error.code === 'CONFLICT') return 'El ayuno cambió en otra pestaña. Revisa los datos actualizados.'
    if (error.code === 'VALIDATION_ERROR') return 'No se guardó. Revisa las horas del ayuno y el reloj del dispositivo.'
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

/** Compact secondary action: icon over a short word, with the full name for assistive technology. */
function IconAction({ icon: Icon, label, name, ...props }: {
  icon: LucideIcon; label: string; name: string; disabled?: boolean; onClick: () => void
}) {
  return (
    <SecondaryButton className="icon-action" aria-label={name} title={name} {...props}>
      <Icon size={20} strokeWidth={1.7} aria-hidden="true" />
      {label}
    </SecondaryButton>
  )
}

function DurationSelect({ value, onChange }: { value: number | null; onChange: (minutes: number) => void }) {
  return (
    <label className="profile-field duration-field"><span>Duración orientativa</span>
      <select value={value ?? ''} onChange={event => onChange(Number(event.target.value))}>
        {value === null && <option value="">Sin elegir</option>}
        {durations.map(minutes => <option key={minutes} value={minutes}>{durationLabel(minutes)}</option>)}
      </select>
    </label>
  )
}

const editorText = {
  start: { save: 'Guardar inicio', done: 'Hora de inicio corregida.' },
  finish: { save: 'Finalizar a esa hora', done: 'Ayuno guardado en el historial.' },
  record: { save: 'Guardar cambios', done: 'Registro actualizado.' },
}

type Editing = {
  draft: FastDraft | null
  stored: boolean
  open: (kind: FastDraft['kind'], session: FastSession) => void
  change: (draft: FastDraft) => void
  close: () => Promise<boolean>
}

/** The single time correction form. Every change is kept as a local draft until saved or discarded. */
function TimesEditor({ draft, session, others, busy, write, register, editing, saved }: {
  draft: FastDraft; session: FastSession; others: FastSession[]
  busy: boolean; write: Write; register: Props['register']; editing: Editing; saved?: () => void
}) {
  const form = useRef<HTMLFormElement>(null)
  const [problem, setProblem] = useState('')
  const { kind } = draft
  const original = { start: toLocalInput(session.startedAt), end: session.endedAt ? toLocalInput(session.endedAt) : '' }
  const dirty = kind === 'finish' ? draft.end !== '' : draft.start !== original.start || draft.end !== original.end
  const max = toLocalInput(new Date().toISOString())

  async function save() {
    // What the controls show wins: a phone may change a date field without reporting it.
    const shown = (name: 'start' | 'end') =>
      (form.current?.elements.namedItem(name) as HTMLInputElement | null)?.value ?? draft[name]
    const times = { start: shown('start'), end: shown('end') }
    if (kind !== 'finish' && times.start === original.start && times.end === original.end) return editing.close()
    const start = fromLocalInput(times.start, session.startedAt)
    const end = kind === 'start' ? null : fromLocalInput(times.end, session.endedAt)
    const found = timesProblem(start, end, Date.now(), others)
    setProblem(found ?? '')
    if (found) return false
    const { id, revision } = session
    const done = await write(store => kind === 'start' ? store.correctStart(id, revision, start)
      : kind === 'finish' ? store.finish(id, revision, end!)
        : store.correct(id, revision, start, end!), editorText[kind].done, undefined, setProblem)
    if (done) saved?.()
    return done
  }

  const actions = useRef({ save, discard: editing.close })
  useEffect(() => { actions.current = { save, discard: editing.close } })
  useEffect(() => {
    register(dirty ? {
      hasChanges: () => true,
      async save() { if (!await actions.current.save()) throw new DomainError('VALIDATION_ERROR') },
      async discard() { if (!await actions.current.discard()) throw new DomainError('TRANSACTION_FAILED') },
    } : null)
    return () => register(null)
  }, [dirty, register])

  const field = (name: 'start' | 'end', label: string) => (
    <label className="profile-field">{label}
      <input type="datetime-local" name={name} value={draft[name]} max={max}
        onChange={event => { setProblem(''); editing.change({ ...draft, [name]: event.target.value }) }} />
    </label>
  )

  return (
    <form ref={form} className="space-y-3" noValidate onSubmit={event => { event.preventDefault(); void save() }}>
      <fieldset className="space-y-3" disabled={busy}>
        {kind !== 'finish' && field('start', 'Inicio del ayuno')}
        {kind !== 'start' && field('end', 'Final del ayuno')}
        {problem && <p role="alert">{problem}</p>}
        {dirty && <p className="text-muted" role="status">
          {editing.stored ? 'Borrador guardado en este dispositivo. Falta aplicar el cambio.' : 'Guardando borrador…'}
        </p>}
        <div className="flex flex-wrap gap-2">
          <PrimaryButton type="submit">{editorText[kind].save}</PrimaryButton>
          <SecondaryButton onClick={() => void editing.close()}>Descartar corrección</SecondaryButton>
        </div>
      </fieldset>
    </form>
  )
}

/** Counts the time since the last fast ended. After a day without fasting it rests again. */
function EatingDial({ since, minutes }: { since: string | null; minutes: number | null }) {
  const now = useNow()
  const elapsed = since === null ? null : Math.max(0, now - Date.parse(since))
  if (elapsed === null || elapsed >= 86_400_000) return <FastDial />
  return <FastDial eating elapsed={elapsed} ratio={Math.min(1, elapsed / ((1440 - (minutes ?? 720)) * 60_000 || 1))} />
}

/** The clock face, always on screen. Without `ratio` there is no ongoing fast and it rests at zero. */
function FastDial({ elapsed = 0, ratio, eating = false }: { elapsed?: number; ratio?: number; eating?: boolean }) {
  const running = ratio !== undefined
  const percent = Math.floor((ratio ?? 0) * 100)
  return (
    <div className={eating ? 'fast-ring eating' : 'fast-ring'}>
      <svg viewBox="0 0 120 120" {...(running && !eating ? {
        role: 'progressbar', 'aria-label': 'Progreso hacia la duración orientativa',
        'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': percent,
      } : { 'aria-hidden': true })}>
        <circle cx="60" cy="60" r="55" />
        {running && <circle cx="60" cy="60" r="55" pathLength="100" strokeDasharray={`${ratio * 100} 100`} />}
      </svg>
      <div>
        <p className="fast-clock" role="timer" aria-label={eating ? 'Tiempo desde el último ayuno' : 'Tiempo transcurrido'}>
          {clockLabel(elapsed)}</p>
        <p className="text-muted">{eating ? 'ventana de alimentación' : running ? `transcurrido · ${percent}%` : 'sin iniciar'}</p>
      </div>
    </div>
  )
}

function ActiveFast({ session, others, busy, write, register, editing }: {
  session: FastSession; others: FastSession[]; busy: boolean; write: Write; register: Props['register']; editing: Editing
}) {
  const now = useNow()
  const { elapsed, remaining, ratio, plannedEnd } = fastingProgress(session, now)
  const [confirming, setConfirming] = useState(false)
  const draft = editing.draft?.sessionId === session.id ? editing.draft : null

  return (
    <GlassCard className="space-y-4" aria-labelledby="fast-heading">
      <h2 id="fast-heading">Ayuno en curso</h2>
      <FastDial elapsed={elapsed} ratio={ratio} />
      <dl className="fast-facts">
        <div><dt>Restante</dt><dd>{clockLabel(remaining, 'ceil')}</dd></div>
        <div><dt>Inicio</dt><dd>{formatInstant(session.startedAt)}</dd></div>
        <div><dt>Fin previsto</dt><dd>{formatInstant(plannedEnd)}</dd></div>
      </dl>
      {remaining === 0 && <p>Alcanzaste la duración orientativa. Puedes finalizar cuando quieras.</p>}
      {elapsed >= 86_400_000 && <p>Ha pasado más de un día desde el inicio. Si olvidaste finalizarlo, usa «Finalizar con otra hora».</p>}
      <fieldset className="space-y-4" disabled={busy}>
        <PrimaryButton className="main-action" disabled={draft !== null}
          onClick={() => void write(store => store.finish(session.id, session.revision), 'Ayuno guardado en el historial.', session.id)}>
          <Square size={18} aria-hidden="true" />Finalizar ayuno
        </PrimaryButton>
        <div className="action-row">
          <IconAction icon={CalendarClock} label="Otra hora" name="Finalizar con otra hora"
            disabled={editing.draft !== null} onClick={() => editing.open('finish', session)} />
          <IconAction icon={Pencil} label="Inicio" name="Corregir inicio"
            disabled={editing.draft !== null} onClick={() => editing.open('start', session)} />
          <IconAction icon={X} label="Cancelar" name="Cancelar ayuno" onClick={() => setConfirming(true)} />
        </div>
      </fieldset>
      {draft && <TimesEditor draft={draft} session={session} others={others} busy={busy}
        write={write} register={register} editing={editing} />}
      <fieldset disabled={busy}>
        <DurationSelect value={session.targetMinutes}
          onChange={minutes => void write(store => store.setTarget(session.id, session.revision, minutes), 'Duración actualizada.')} />
      </fieldset>
      {confirming && <ConfirmDialog title="¿Cancelar este ayuno?" detail="Se descartará y no aparecerá en el historial."
        keepLabel="Seguir con el ayuno" confirmLabel="Sí, cancelar ayuno" keep={() => setConfirming(false)} confirm={() => {
          setConfirming(false)
          void write(store => store.remove(session.id, session.revision), 'Ayuno cancelado.')
        }} />}
    </GlassCard>
  )
}

function IdleFast({ preference, since, busy, write, navigate }: {
  preference: FastingPreference | null; since: string | null; busy: boolean; write: Write; navigate: Props['navigate']
}) {
  const [chosen, setChosen] = useState<number | null>(null)
  const settings = (
    <a className="button button-secondary icon-action" href={profilePaths.fasting} onClick={navigate}>
      <Settings2 size={20} strokeWidth={1.7} aria-hidden="true" />Ayuno y horarios
    </a>
  )
  if (preference?.mode === 'disabled') {
    return (
      <GlassCard className="space-y-4">
        <FastDial />
        <EmptyState title="Ayuno desactivado" action={settings}>Puedes activarlo en tu perfil cuando quieras.</EmptyState>
      </GlassCard>
    )
  }
  const minutes = chosen ?? preference?.fastingMinutes ?? null
  const usual = preference?.mode === 'habitual' ? describeFastingWindow(preference)?.usualEnd : null
  return (
    <GlassCard className="space-y-4" aria-labelledby="fast-heading">
      <h2 id="fast-heading">Sin ayuno en curso</h2>
      <EatingDial since={since} minutes={minutes} />
      <fieldset className="space-y-4" disabled={busy}>
        <DurationSelect value={minutes} onChange={setChosen} />
        <div className="start-row">
          <PrimaryButton className="main-action" disabled={minutes === null}
            onClick={() => void write(store => store.start(minutes!), 'Ayuno iniciado.')}>
            <Play size={18} aria-hidden="true" />Iniciar ayuno
          </PrimaryButton>
          {settings}
        </div>
      </fieldset>
      <p>La duración es orientativa y puedes finalizar en cualquier momento.</p>
      {usual && <p>Tu horario habitual: de {preference!.usualStartTime} a {usual.time}{usual.nextDay && ' del día siguiente'}.</p>}
    </GlassCard>
  )
}

/** The longest fast that ended on each of the last 14 days, next to the latest chosen duration. */
function FastBars({ rows }: { rows: FastSession[] }) {
  const days = lastDays(localDay(new Date().toISOString()), 14).reverse().map(date => {
    const minutes = rows.filter(row => localDay(row.endedAt!) === date)
      .map(row => (Date.parse(row.endedAt!) - Date.parse(row.startedAt)) / 60_000)
    const longest = minutes.length ? Math.max(...minutes) : null
    return { date, value: longest, text: longest === null ? '' : minutesLabel(longest) }
  })
  if (days.every(day => day.value === null)) return null
  const target = rows[0].targetMinutes
  return <DayBars tone="fast" label="Horas de ayuno de los últimos 14 días" days={days} target={target}
    targetText={`orientativo ${durationLabel(target)}`} tick={value => `${Math.round(value / 60)} h`} />
}

function History({ rows, active, busy, write, register, editing, open, onToggle }: {
  rows: FastSession[]; active: FastSession | null; busy: boolean; write: Write; register: Props['register']; editing: Editing
  open: boolean; onToggle: (open: boolean) => void
}) {
  const [count, setCount] = useState(10)
  const [deleting, setDeleting] = useState<FastSession | null>(null)
  const [updated, setUpdated] = useState<string | null>(null)
  // A recovered correction must be visible even if its record is further down.
  const shown = Math.max(count, rows.findIndex(row => row.id === editing.draft?.sessionId) + 1)
  return (
    <GlassCard className="space-y-3" aria-labelledby="history-heading">
      {/* A correction in progress is never hidden. */}
      <details className="disclosure" open={open || rows.some(row => row.id === editing.draft?.sessionId)}
        onToggle={event => onToggle(event.currentTarget.open)}>
      <summary><h2 id="history-heading">Historial de ayunos</h2></summary>
      <div className="space-y-3">
      {rows.length > 0 && (open || editing.draft !== null) && <FastBars rows={rows} />}
      {rows.length === 0 ? <p>Aquí aparecerán los ayunos que finalices.</p> : (
        <ol className="fast-history" aria-labelledby="history-heading">
          {rows.slice(0, shown).map(row => (
            <li key={row.id} className="space-y-2">
              <div>
                <p className="font-medium">{spanLabel(row.startedAt, row.endedAt!)}</p>
                <p>{formatInstant(row.startedAt)} → {formatInstant(row.endedAt!)}</p>
                <p className="text-muted">Orientativo: {durationLabel(row.targetMinutes)}</p>
                {updated === row.id && editing.draft === null && <p role="status">Cambios guardados.</p>}
              </div>
              {editing.draft?.sessionId === row.id ? (
                <TimesEditor draft={editing.draft} session={row} busy={busy} write={write} register={register} editing={editing}
                  saved={() => setUpdated(row.id)}
                  others={[...rows.filter(other => other.id !== row.id), ...(active ? [active] : [])]} />
              ) : (
                <div className="flex flex-wrap gap-2">
                  <SecondaryButton disabled={busy || editing.draft !== null} aria-label={`Editar ayuno del ${formatInstant(row.startedAt)}`}
                    onClick={() => { setUpdated(null); editing.open('record', row) }}>Editar</SecondaryButton>
                  <SecondaryButton disabled={busy} aria-label={`Borrar ayuno del ${formatInstant(row.startedAt)}`}
                    onClick={() => setDeleting(row)}>Borrar</SecondaryButton>
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
      {rows.length > shown && <SecondaryButton onClick={() => setCount(shown + 10)}>Ver más</SecondaryButton>}
      </div>
      </details>
      {deleting && <ConfirmDialog title="¿Borrar este registro?"
        detail={`Se eliminará el ayuno del ${formatInstant(deleting.startedAt)}. No se puede recuperar.`}
        keepLabel="Conservar" confirmLabel="Sí, borrar" keep={() => setDeleting(null)} confirm={() => {
          const row = deleting
          setDeleting(null)
          void write(store => store.remove(row.id, row.revision), 'Registro borrado.')
        }} />}
    </GlassCard>
  )
}

/** Keeps the ongoing time and the day itself current without redrawing the rest of the screen. */
function TodaySummary(props: Omit<Parameters<typeof DaySummary>[0], 'now' | 'today'>) {
  const now = useNow()
  return <DaySummary {...props} now={now} today={localDay(new Date(now).toISOString())} />
}

export default function TodayRoute({ register, navigate, applyAppearance, companion, children }: Props & { companion?: ReactNode; children?: ReactNode }) {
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
  // The fast just finished in this visit, which can still be resumed.
  const [finished, setFinished] = useState<string | null>(null)
  const [historyOpen, setHistoryOpen] = useState(false)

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

  const write: Write = async (operation, done, justFinished, failed) => {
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
    if (failure && failed) failed(failure)
    else setError(failure)
    if (!failure) {
      setNotice(done)
      setFinished(justFinished ?? null)
    }
    setBusy(false)
    busyRef.current = false
    return !failure
  }

  // Drafts update the screen at once; the store keeps the writes in order.
  // Only the latest write may report the draft as stored.
  const [storing, setStoring] = useState(false)
  const latestWrite = useRef(0)
  function persist(draft: FastDraft) {
    setState(state => state && { ...state, draft })
    setStoring(true)
    const sequence = ++latestWrite.current
    const { id: _id, ...fields } = draft
    void store!.saveDraft(fields).then(
      () => { if (sequence === latestWrite.current) setStoring(false) },
      error => setError(message(error)),
    )
  }
  const editing: Editing = {
    // A draft whose record no longer exists would leave every «Editar» disabled.
    draft: state?.draft && [state.active, ...state.history].some(row => row?.id === state.draft!.sessionId)
      ? state.draft : null,
    stored: !storing,
    change: persist,
    open(kind, session) {
      setNotice('')
      persist({
        id: 'editor', kind, sessionId: session.id, revision: session.revision,
        start: toLocalInput(session.startedAt), end: session.endedAt ? toLocalInput(session.endedAt) : '',
      })
    },
    async close() {
      setState(state => state && { ...state, draft: null })
      try {
        await store!.discardDraft()
        return true
      } catch (error) {
        setError(message(error))
        return false
      }
    },
  }
  // The goal time changes with starting, finishing or correcting a fast.
  const goalKey = state ? `${state.active?.startedAt} ${state.active?.targetMinutes}` : ''
  useEffect(() => {
    // Offline or unreachable: it is sent again the next time.
    if (goalKey) void syncReminders().catch(() => undefined)
  }, [goalKey])

  const resumable = state && !state.active && state.history[0]?.id === finished ? state.history[0] : null

  const ready = state !== null && preference !== undefined
  return (
    <>
      {error && <p role="alert">{error}</p>}
      {profileError && <p role="alert">No se pudo leer la configuración del perfil.</p>}
      <p role="status">{notice}</p>
      {resumable && <SecondaryButton disabled={busy}
        onClick={() => void write(store => store.resume(resumable.id, resumable.revision), 'El ayuno sigue en curso.')}>
        Deshacer finalización
      </SecondaryButton>}
      {!ready && <GlassCard>
        {error ? <SecondaryButton onClick={() => { setError(''); setAttempt(attempt + 1) }}>Volver a intentar</SecondaryButton>
          : <p>Abriendo el ayuno…</p>}
      </GlassCard>}
      {ready && (
        <>
          {state.active
            ? <ActiveFast key={state.active.id} session={state.active} others={state.history}
                busy={busy} write={write} register={register} editing={editing} />
            : <IdleFast preference={preference} since={state.history[0]?.endedAt ?? null} busy={busy} write={write} navigate={navigate} />}
          {companion}
          <TodaySummary active={state.active} history={state.history} applyAppearance={applyAppearance} navigate={navigate}
            editFasting={() => {
              setHistoryOpen(true)
              document.getElementById(state.active ? 'fast-heading' : 'history-heading')?.scrollIntoView({ block: 'start' })
            }} />
          {children}
          <History rows={state.history} active={state.active} busy={busy} write={write} register={register} editing={editing}
            open={historyOpen} onToggle={setHistoryOpen} />
        </>
      )}
    </>
  )
}
