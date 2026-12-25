import { useEffect, useState, type MouseEventHandler, type ReactNode } from 'react'
import { EmptyState, GlassCard, PrimaryButton, SecondaryButton } from '../../../../packages/shared-ui/components'
import type { PendingChanges } from '../changes/pending-changes'
import type { MetricKey } from '../data/schemas/enums'
import type { Profile } from '../data/schemas/health'
import type { AppearancePreference } from '../data/schemas/preferences'
import { defaultAppearance, defaultMetricVisible, openProfilePreview, sampleName, type ProfilePreview } from '../domain/profile/preview'
import { profilePaths, profileTitles as titles, type ProfilePath } from '../shell-paths'
import { MemoryCard } from './MemoryCard'
import { FastingEditor, PersonalEditor, storageMessage } from './ProfileEditor'

type Appearance = Parameters<ProfilePreview['saveAppearance']>[0]
type Navigation = {
  register: (changes: PendingChanges | null) => void
  navigate: MouseEventHandler<HTMLAnchorElement>
}
function Back({ navigate }: Pick<Navigation, 'navigate'>) {
  return <a className="button button-secondary" href={profilePaths.home} onClick={navigate}>Volver a Perfil</a>
}

function ProfileHome({ profile, navigate }: { profile: Profile; navigate: Navigation['navigate'] }) {
  return (
    <>
      <GlassCard className="space-y-3">
        <h2>{profile.displayName && profile.displayName !== sampleName ? profile.displayName : 'Tu perfil'}</h2>
        <p>{profile.timezone}</p>
      </GlassCard>
      <GlassCard className="space-y-3">
        <h2>Personalización</h2>
        <ul className="profile-links">
          <li><a href={profilePaths.personal} onClick={navigate}>{titles[profilePaths.personal]}</a></li>
          <li><a href={profilePaths.fasting} onClick={navigate}>{titles[profilePaths.fasting]}</a></li>
        </ul>
      </GlassCard>
      <GlassCard className="space-y-3">
        <h2>Experiencia</h2>
        <ul className="profile-links">
          <li><a href={profilePaths.life} onClick={navigate}>{titles[profilePaths.life]}</a></li>
          <li><a href={profilePaths.appearance} onClick={navigate}>{titles[profilePaths.appearance]}</a></li>
          <li><a href={profilePaths.metrics} onClick={navigate}>{titles[profilePaths.metrics]}</a></li>
        </ul>
      </GlassCard>
      <GlassCard className="space-y-2">
        <h2>Cuenta y datos</h2>
        <p>Tus datos se guardan solo en este dispositivo. Haz copias de seguridad para no perderlos.
          Peso y medidas se registran en Progreso.</p>
      </GlassCard>
    </>
  )
}

function GoalCard({ store }: { store: ProfilePreview }) {
  const [value, setValue] = useState<string | null>(null)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    let live = true
    void store.goalKg().then(kg => { if (live) setValue(String(kg ?? '')) }, error => { if (live) setError(storageMessage(error)) })
    return () => { live = false }
  }, [store])

  return (
    <GlassCard className="space-y-3">
      <h2>Objetivo</h2>
      <form className="space-y-3" noValidate aria-label="Peso objetivo" onSubmit={event => {
        event.preventDefault()
        setNotice('')
        setError('')
        const kg = value?.trim() ? Number(value) : null
        void store.setGoalKg(kg).then(() => setNotice(kg === null ? 'Sin peso objetivo.' : 'Objetivo guardado.'),
          error => setError(storageMessage(error)))
      }}>
        <label className="profile-field">Peso objetivo en kg (opcional)
          <input type="number" step="any" inputMode="decimal" disabled={value === null} value={value ?? ''}
            onChange={event => { setValue(event.target.value); setNotice('') }} />
        </label>
        <SecondaryButton type="submit" disabled={value === null}>Guardar objetivo</SecondaryButton>
      </form>
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
    </GlassCard>
  )
}

function AppearancePanel({ store, value, saved, navigate }: {
  store: ProfilePreview; value: AppearancePreference | null
  saved: (row: AppearancePreference) => void; navigate: Navigation['navigate']
}) {
  const selected = value ?? defaultAppearance
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function change(fields: Appearance) {
    setBusy(true)
    setError('')
    try {
      saved(await store.saveAppearance(fields, value?.revision ?? null))
    } catch (error) {
      setError(storageMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <GlassCard className="space-y-4" aria-busy={busy}>
      <fieldset className="space-y-4" disabled={busy}>
        <label className="profile-field">Tema
          <select value={selected.theme} onChange={event => {
            const theme = event.target.value as Appearance['theme']
            void change({ theme, transparency: selected.transparency, motion: selected.motion })
          }}>
            <option value="auto">Automático</option><option value="light">Claro</option><option value="dark">Oscuro</option>
          </select>
        </label>
        {(['transparency', 'motion'] as const).map(field => (
          <label className="profile-field" key={field}>{field === 'transparency' ? 'Transparencia' : 'Movimiento'}
            <select value={selected[field]} onChange={event => {
              const fields = { theme: selected.theme, transparency: selected.transparency, motion: selected.motion }
              fields[field] = event.target.value as Appearance[typeof field]
              void change(fields)
            }}>
              <option value="auto">Según el sistema</option><option value="normal">Normal</option><option value="reduced">Reducido</option>
            </select>
          </label>
        ))}
      </fieldset>
      {error && <p role="alert">{error}</p>}
      <Back navigate={navigate}/>
    </GlassCard>
  )
}

const metricLabels: Record<MetricKey, string> = {
  weight_measurements: 'Peso y medidas', calories: 'Calorías', balance: 'Balance energético', protein_macros: 'Proteína y macros',
  activity: 'Actividad', hydration: 'Hidratación', sleep: 'Sueño', streaks: 'Rachas',
}
type Metrics = Awaited<ReturnType<ProfilePreview['metrics']>>

function MetricsPanel({ store, navigate }: { store: ProfilePreview; navigate: Navigation['navigate'] }) {
  const [data, setData] = useState<Metrics | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  useEffect(() => {
    let live = true
    void store.metrics().then(value => { if (live) setData(value) }, error => { if (live) setError(storageMessage(error)) })
    return () => { live = false }
  }, [store])
  async function change(write: () => Promise<unknown>) {
    setBusy(true)
    setNotice('')
    setError('')
    try {
      await write()
      setData(await store.metrics())
      setNotice('Guardado en este dispositivo.')
    } catch (error) {
      setError(storageMessage(error))
    } finally {
      setBusy(false)
    }
  }
  return (
    <GlassCard className="space-y-4" aria-busy={busy}>
      {data ? (
        <fieldset className="profile-options" disabled={busy}>
          <legend className="mb-3">Métricas de la muestra</legend>
          <label className="choice">
            <input type="checkbox" checked={data.general?.metricsHidden ?? false} onChange={event => {
              const checked = event.target.checked
              void change(() => store.setMetricsHidden(checked, data.general?.revision ?? null))
            }}/>
            Ocultar todas las métricas
          </label>
          <p>El control general conserva tus selecciones individuales.</p>
          {Object.entries(metricLabels).map(([id, label]) => {
            const key = id as MetricKey
            const preference = data.individual.find(row => row.metricKey === key)
            return (
              <label className="choice" key={key}>
                <input type="checkbox" checked={preference?.visible ?? defaultMetricVisible(key)} onChange={event => {
                  const checked = event.target.checked
                  void change(() => store.setMetric(key, checked, preference?.revision ?? null))
                }}/>
                {label}
              </label>
            )
          })}
        </fieldset>
      ) : !error && <p role="status">Cargando métricas…</p>}
      {error && <p role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}
      <Back navigate={navigate}/>
    </GlassCard>
  )
}

function PersonalForm({ store, ...navigation }: Navigation & { store: ProfilePreview }) {
  return <LoadForm load={() => store.editor('personal_profile')} store={store} {...navigation}
    render={(model, refresh) => <PersonalEditor model={model} refresh={refresh} {...navigation}/>}/>
}

function FastingForm({ store, ...navigation }: Navigation & { store: ProfilePreview }) {
  return <LoadForm load={() => store.editor('fasting_preferences')} store={store} {...navigation}
    render={(model, refresh) => <FastingEditor model={model} refresh={refresh} {...navigation}/>}/>
}

function LoadForm<T>({ load, store, render, navigate }: Navigation & {
  load: () => Promise<T>; store: ProfilePreview; render: (model: T, refresh: (notice: string) => void) => ReactNode
}) {
  const [model, setModel] = useState<T | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [cycle, setCycle] = useState(0)
  // The route and store identify the loader. A successful save/discard starts a fresh session.
  const [loader] = useState(() => load)
  useEffect(() => {
    let live = true
    void loader().then(value => { if (live) setModel(value) }, error => { if (live) setError(storageMessage(error)) })
    return () => { live = false }
  }, [cycle, loader, store])
  return (
    <>
      {notice && <p role="status">{notice}</p>}
      {model ? render(model, message => {
        setNotice(message)
        setModel(null)
        setCycle(cycle + 1)
      }) : <GlassCard className="space-y-3">
        {error ? <p role="alert">{error}</p> : <p role="status">Abriendo el formulario…</p>}
        <Back navigate={navigate}/>
      </GlassCard>}
    </>
  )
}

export default function ProfileRoute({ path, applyAppearance, ...navigation }: Navigation & {
  path: ProfilePath; applyAppearance: (value: Appearance) => void
}) {
  const [store, setStore] = useState<ProfilePreview | null>(null)
  const [profile, setProfile] = useState<Profile | null>(null)
  const [appearance, setAppearance] = useState<AppearancePreference | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let live = true
    let connection: ProfilePreview | undefined
    void openProfilePreview().then(async opened => {
      connection = opened
      if (!live) { opened.close(); return }
      const [row, appearance] = await Promise.all([opened.profile(), opened.appearance()])
      if (!live) return
      setProfile(row)
      setAppearance(appearance)
      applyAppearance(appearance ?? defaultAppearance)
      setStore(opened)
    }).catch(error => {
      connection?.close()
      if (live) setError(storageMessage(error))
    })
    return () => { live = false; connection?.close() }
  }, [applyAppearance, attempt])

  async function start() {
    if (!store) return
    setBusy(true)
    setError('')
    try {
      setProfile(await store.startSample())
      // Ask the browser not to evict the records when space runs low. Refusal changes nothing.
      void navigator.storage?.persist?.()
    } catch (error) {
      setError(storageMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      {error && <p role="alert">{error}</p>}
      {!store && <GlassCard>
        {error ? <SecondaryButton onClick={() => { setError(''); setAttempt(attempt + 1) }}>Volver a intentar</SecondaryButton>
          : <p role="status">Abriendo el perfil local…</p>}
      </GlassCard>}
      {store && !profile && (
        <GlassCard>
          <EmptyState title="Tu perfil" action={<PrimaryButton loading={busy} onClick={() => void start()}>Crear mi perfil</PrimaryButton>}>
            Se guarda solo en este dispositivo y puedes dejar en blanco lo que quieras.
          </EmptyState>
        </GlassCard>
      )}
      {store && profile && (
        <>
          {path === profilePaths.home && (
            <>
              <ProfileHome profile={profile} navigate={navigation.navigate}/>
              <GoalCard store={store}/>
              <MemoryCard applyAppearance={applyAppearance}/>
            </>
          )}
          {path === profilePaths.personal && <PersonalForm store={store} {...navigation}/>}
          {path === profilePaths.fasting && <FastingForm store={store} {...navigation}/>}
          {path === profilePaths.appearance && (
            <>
              <AppearancePanel store={store} value={appearance} navigate={navigation.navigate} saved={row => {
                setAppearance(row)
                applyAppearance(row)
                setNotice('Guardado en este dispositivo.')
              }}/>
              {notice && <p role="status">{notice}</p>}
            </>
          )}
          {path === profilePaths.metrics && <MetricsPanel store={store} navigate={navigation.navigate}/>}
        </>
      )}
    </>
  )
}
