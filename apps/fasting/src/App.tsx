import { useEffect, useLayoutEffect, useState, type ReactNode } from 'react'
import {
  EmptyState, FloatingNavigation, GlassCard, PrimaryButton, SecondaryButton, StatusIndicator,
} from '../../../packages/shared-ui/components'
import { demoPath, destinations } from './routes'

const themes = [
  ['auto', 'Automático'],
  ['light', 'Claro'],
  ['dark', 'Oscuro'],
] as const

type Theme = (typeof themes)[number][0]

function UpdateNotice() {
  const [dismissed, setDismissed] = useState(false)
  const [updating, setUpdating] = useState(false)
  const [error, setError] = useState(false)
  const [waiting, setWaiting] = useState<ServiceWorker | null>(null)

  useEffect(() => {
    if (import.meta.env.DEV || !('serviceWorker' in navigator)) return
    let mounted = true
    let registration: ServiceWorkerRegistration | undefined
    let installing: ServiceWorker | null = null
    const showUpdate = () => {
      if (mounted && navigator.serviceWorker.controller && registration?.waiting) {
        setWaiting(registration.waiting)
      }
    }
    const watchInstall = () => {
      installing?.removeEventListener('statechange', showUpdate)
      installing = registration?.installing ?? null
      installing?.addEventListener('statechange', showUpdate)
      showUpdate()
    }

    void navigator.serviceWorker.register('/sw.js').then((result) => {
      if (!mounted) return
      registration = result
      watchInstall()
      registration.addEventListener('updatefound', watchInstall)
    }).catch((cause: unknown) => console.error('Falló el registro offline de Ritmo', cause))

    return () => {
      mounted = false
      registration?.removeEventListener('updatefound', watchInstall)
      installing?.removeEventListener('statechange', showUpdate)
    }
  }, [])

  if (!waiting) return null

  function applyUpdate(worker: ServiceWorker) {
    setError(false)
    setUpdating(true)

    function checkActivation() {
      if (worker.state === 'activated') {
        worker.removeEventListener('statechange', checkActivation)
        window.location.reload()
      }
      if (worker.state === 'redundant') {
        worker.removeEventListener('statechange', checkActivation)
        setUpdating(false)
        setError(true)
      }
    }

    worker.addEventListener('statechange', checkActivation)
    if (worker.state === 'installed') worker.postMessage({ type: 'SKIP_WAITING' })
    checkActivation()
  }

  if (dismissed) {
    return <SecondaryButton onClick={() => setDismissed(false)}>Ver actualización</SecondaryButton>
  }

  return (
    <aside className="update-notice space-y-2" aria-label="Actualización de Ritmo">
      <p role="status">Hay una actualización de Ritmo. Puedes aplicarla cuando estés listo para recargar.</p>
      <div className="flex flex-wrap gap-2">
        <PrimaryButton loading={updating} onClick={() => applyUpdate(waiting)}>
          {updating ? 'Actualizando…' : 'Actualizar y recargar'}
        </PrimaryButton>
        <SecondaryButton disabled={updating} onClick={() => setDismissed(true)}>Más tarde</SecondaryButton>
      </div>
      {error && <p role="alert">No se pudo aplicar la actualización. Inténtalo de nuevo.</p>}
    </aside>
  )
}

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

function Layout({ title, path, children }: { title: string; path: string; children: ReactNode }) {
  return (
    <>
      <a className="skip-link" href="#contenido">Ir al contenido</a>
      <header className="brand" aria-label="Ritmo">
        <span aria-hidden="true">RITMO</span>
        <span aria-hidden="true">Ritmo</span>
      </header>
      <main id="contenido" tabIndex={-1} className="space-y-4">
        <h1>{title}</h1>
        <UpdateNotice />
        {children}
      </main>
      <FloatingNavigation items={destinations} currentPath={path} />
    </>
  )
}

export function App() {
  const path = window.location.pathname.replace(/\/$/, '') || '/'
  const demo = path === demoPath
  const destination = destinations.find(({ href }) => href === path)
  const title = demo ? 'Demostración de componentes' : destination?.label ?? 'Página no disponible'
  const [theme, setTheme] = useState<Theme>('auto')
  const [solid, setSolid] = useState(false)
  const [quiet, setQuiet] = useState(false)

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
      <Layout title={title} path={path}>
        {demo ? (
          <Demo theme={theme} onTheme={setTheme} solid={solid} onSolid={setSolid} quiet={quiet} onQuiet={setQuiet} />
        ) : (
          <GlassCard className="space-y-3">
            <StatusIndicator state={destination ? 'pending' : 'unavailable'} />
            <EmptyState title={destination ? 'Sección en preparación' : 'No encontramos esta página'}>
              {destination
                ? 'Esta sección estará disponible en una próxima etapa de Ritmo.'
                : 'Elige un destino en la navegación principal.'}
            </EmptyState>
          </GlassCard>
        )}
      </Layout>
    </div>
  )
}
