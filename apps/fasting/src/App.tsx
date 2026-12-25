import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useState, type MouseEventHandler, type ReactNode } from 'react'
import {
  EmptyState, FloatingNavigation, GlassCard, PrimaryButton, SecondaryButton, StatusIndicator,
} from '../../../packages/shared-ui/components'
import { destinations } from './routes'
import { appBase, demoPath, profilePaths, profileTitles, shellDestinations, type ProfilePath } from './shell-paths'
import type { AppearancePreference } from './data/schemas/preferences'
import { useUpdate } from './pwa/useUpdate'
import { UpdateNotice } from './pwa/UpdateNotice'
import { usePendingChanges } from './changes/usePendingChanges'
import { ChangeDialog } from './changes/ChangeDialog'
import type { PendingChanges } from './changes/pending-changes'

const themes = [
  ['auto', 'Automático'],
  ['light', 'Claro'],
  ['dark', 'Oscuro'],
] as const

type Theme = (typeof themes)[number][0]
const ProfileRoute = lazy(() => import('./profile/ProfileRoute'))
const TodayRoute = lazy(() => import('./today/TodayRoute'))
const Hydration = lazy(() => import('./journal/Hydration'))
const ProgressRoute = lazy(() => import('./journal/ProgressRoute'))
const WellbeingRoute = lazy(() => import('./journal/WellbeingRoute'))
const MealsRoute = lazy(() => import('./journal/MealsRoute'))
const BackupCard = lazy(() => import('./profile/BackupCard'))
const RemindersCard = lazy(() => import('./profile/RemindersCard'))
const LifeCard = lazy(() => import('./life/LifeCard'))
const LifeRoute = lazy(() => import('./life/LifeRoute'))

function Demo({ theme, onTheme, solid, onSolid, quiet, onQuiet }: {
  theme: Theme
  onTheme: (theme: Theme) => void
  solid: boolean
  onSolid: (value: boolean) => void
  quiet: boolean
  onQuiet: (value: boolean) => void
}) {
  const [sample, setSample] = useState(false)

  return (
    <>
      <GlassCard className="space-y-4" aria-labelledby="appearance-heading">
        <h2 id="appearance-heading">Apariencia</h2>
        <fieldset>
          <legend>Tema</legend>
          <div className="flex flex-wrap gap-2">
            {themes.map(([value, label]) => (
              <label className="choice" key={value}>
                <input type="radio" name="theme" checked={theme === value} onChange={() => onTheme(value)} />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
        <label className="choice">
          <input type="checkbox" checked={solid} onChange={(event) => onSolid(event.target.checked)} />
          Reducir transparencia
        </label>
        <label className="choice">
          <input type="checkbox" checked={quiet} onChange={(event) => onQuiet(event.target.checked)} />
          Reducir movimiento
        </label>
      </GlassCard>
      <GlassCard className="space-y-4" aria-labelledby="sample-heading">
        <h2 id="sample-heading">Estados de ejemplo</h2>
        <div role="status"><StatusIndicator state={sample ? 'confirmed' : 'pending'} /></div>
        <div className="flex flex-wrap gap-2">
          <PrimaryButton disabled={sample} onClick={() => setSample(true)}>Confirmar ejemplo</PrimaryButton>
          <SecondaryButton disabled={!sample} onClick={() => setSample(false)}>Restablecer ejemplo</SecondaryButton>
        </div>
      </GlassCard>
    </>
  )
}

function Layout({ title, path, navigate, children }: {
  title: string
  path: string
  navigate: MouseEventHandler<HTMLAnchorElement>
  children: ReactNode
}) {
  return (
    <>
      <a className="skip-link" href="#contenido">Ir al contenido</a>
      <header className="brand" aria-label="Ritmo">
        <span aria-hidden="true">RITMO</span>
        <span aria-hidden="true">Ritmo</span>
      </header>
      <main id="contenido" tabIndex={-1} className="space-y-4">
        <h1>{title}</h1>
        {children}
      </main>
      <FloatingNavigation items={destinations} currentPath={path} onNavigate={navigate} />
    </>
  )
}

export function App() {
  const rawPath = window.location.pathname
  const path = rawPath === appBase || rawPath === appBase.slice(0, -1) ? appBase : rawPath.replace(/\/$/, '') || '/'
  const demo = path === demoPath
  const profilePath = Object.hasOwn(profileTitles, path) ? path as ProfilePath : null
  const destination = destinations.find(({ href }) => href === path)
  const title = demo ? 'Demostración de componentes'
    : profilePath ? profileTitles[profilePath] : destination?.label ?? 'Página no disponible'
  const [theme, setTheme] = useState<Theme>('auto')
  const [solid, setSolid] = useState(false)
  const [quiet, setQuiet] = useState(false)
  const [routeChanges, setRouteChanges] = useState<PendingChanges | null>(null)
  const applyAppearance = useCallback(({ theme, transparency, motion }: Pick<AppearancePreference, 'theme' | 'motion' | 'transparency'>) => {
    setTheme(theme)
    setSolid(transparency === 'reduced')
    setQuiet(motion === 'reduced')
  }, [])
  const editingDemo = demo && new URLSearchParams(window.location.search).get('edicion') === '1'
  const [fixture] = useState(() => ({ saved: 'Arena', draft: 'Arena' }))
  const [draft, setDraft] = useState(fixture.draft)
  const changes = useMemo<PendingChanges>(() => ({
    hasChanges: () => fixture.draft !== fixture.saved,
    async save() {
      fixture.saved = fixture.draft
    },
    discard() {
      fixture.draft = fixture.saved
      setDraft(fixture.saved)
    },
  }), [fixture])
  const guard = usePendingChanges(routeChanges ?? changes)
  const update = useUpdate()

  useEffect(() => {
    document.title = `${title} · Ritmo`
  }, [title])

  useLayoutEffect(() => {
    const root = document.documentElement
    const systemTheme = window.matchMedia('(prefers-color-scheme: dark)')
    const themeColor = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
    const syncThemeColor = () => {
      if (themeColor) themeColor.content = getComputedStyle(root).getPropertyValue('--background').trim()
    }

    root.dataset.theme = theme
    syncThemeColor()
    if (theme === 'auto') {
      systemTheme.addEventListener('change', syncThemeColor)
      return () => systemTheme.removeEventListener('change', syncThemeColor)
    }
  }, [theme])

  return (
    <div
      className="shell"
      data-solid={solid || undefined} data-quiet={quiet || undefined}
    >
      <Layout title={title} path={profilePath ? profilePaths.home : path} navigate={guard.navigate}>
        <UpdateNotice {...update} protect={guard.protect} />
        {editingDemo && (
          <GlassCard className="space-y-3" aria-label="Edición de prueba">
            <p>La edición de prueba solo se conserva en esta pestaña durante la visita.</p>
            <label className="choice">
              Muestra mineral
              <select value={draft} onChange={(event) => {
                fixture.draft = event.target.value
                setDraft(fixture.draft)
              }}>
                <option>Arena</option>
                <option>Piedra</option>
              </select>
            </label>
            <SecondaryButton onClick={() => guard.protect(() => window.location.reload())}>
              Recargar demo
            </SecondaryButton>
          </GlassCard>
        )}
        {demo ? (
          <Demo theme={theme} onTheme={setTheme} solid={solid} onSolid={setSolid} quiet={quiet} onQuiet={setQuiet} />
        ) : profilePath === profilePaths.life ? (
          <Suspense fallback={<p role="status">Cargando Ritmo Life…</p>}>
            <LifeRoute applyAppearance={applyAppearance} navigate={guard.navigate}/>
          </Suspense>
        ) : profilePath ? (
          <Suspense fallback={<p role="status">Cargando perfil…</p>}>
            <ProfileRoute path={profilePath} register={setRouteChanges} navigate={guard.navigate} applyAppearance={applyAppearance}/>
            {profilePath === profilePaths.home && <><RemindersCard /><BackupCard /></>}
          </Suspense>
        ) : path === shellDestinations[0] ? (
          <Suspense fallback={<p role="status">Cargando Hoy…</p>}>
            <TodayRoute register={setRouteChanges} navigate={guard.navigate} applyAppearance={applyAppearance}
              companion={<Suspense fallback={null}><LifeCard applyAppearance={applyAppearance} navigate={guard.navigate}/></Suspense>}>
              <Suspense fallback={<p role="status">Cargando hidratación…</p>}>
                <Hydration applyAppearance={applyAppearance}/>
              </Suspense>
            </TodayRoute>
          </Suspense>
        ) : path === shellDestinations[1] ? (
          <Suspense fallback={<p role="status">Cargando Comidas…</p>}>
            <MealsRoute applyAppearance={applyAppearance}/>
          </Suspense>
        ) : path === shellDestinations[2] ? (
          <Suspense fallback={<p role="status">Cargando Progreso…</p>}>
            <ProgressRoute applyAppearance={applyAppearance}/>
          </Suspense>
        ) : path === shellDestinations[3] ? (
          <Suspense fallback={<p role="status">Cargando Bienestar…</p>}>
            <WellbeingRoute applyAppearance={applyAppearance}/>
          </Suspense>
        ) : (
          <GlassCard className="space-y-3">
            <StatusIndicator state="unavailable" />
            <EmptyState title="No encontramos esta página">
              Elige un destino en la navegación principal.
            </EmptyState>
          </GlassCard>
        )}
      </Layout>
      {guard.open && <ChangeDialog decide={guard.decide} busy={guard.busy} error={guard.error} />}
    </div>
  )
}
