import type { MouseEventHandler } from 'react'
import { GlassCard } from '../../../../packages/shared-ui/components'
import { dismissable, sources } from '../domain/life/insights'
import type { ApplyAppearance } from '../journal/useDisplay'
import { profilePaths, shellDestinations } from '../shell-paths'
import { Companion } from './characters'
import { useLife } from './useLife'

/** The companion on Hoy. Nothing is drawn while it is turned off. */
export default function LifeCard({ applyAppearance, navigate }: { applyAppearance: ApplyAppearance; navigate: MouseEventHandler<HTMLAnchorElement> }) {
  const { state, message, earned, today, write } = useLife(applyAppearance)
  if (!state || !message || !state.settings.enabled) return null
  const { settings, constancy } = state
  return (
    <GlassCard className="life-card" aria-label="Tu compañero">
      <a href={profilePaths.life} onClick={navigate} aria-label="Abrir Ritmo Life">
        <Companion character={settings.character} mood={message.mood} accessory={settings.accessory} holding={state.garden.stage === 0} still={!settings.animations} />
      </a>
      <div className="space-y-1">
        <p aria-live="polite">{message.text}{earned > 0 && <strong> +{earned} XP</strong>}</p>
        {message.insight && <p className="life-source">{sources[message.insight.kind]}</p>}
        {message.insight?.id === 'not-filling' && <p><a href={shellDestinations[1]} onClick={navigate}>Ver recetas en Comidas</a></p>}
        {message.reflect && <p><a href={profilePaths.life} onClick={navigate}>Hacer la reflexión</a></p>}
        {message.insight && dismissable(message.insight.id) && (
          <button type="button" className="life-less" onClick={() => void write(store => store.quiet(message.insight!.id, today))}>
            Menos avisos así
          </button>
        )}
        <p className="life-source">Nivel {state.level} · {constancy.done} de {constancy.target} días esta semana</p>
        <div className="goal-track slim" role="progressbar" aria-label={`Experiencia del nivel ${state.level}`}
          aria-valuemin={0} aria-valuemax={state.span} aria-valuenow={state.into}>
          <div style={{ width: `${Math.round(state.into / state.span * 100)}%` }} />
        </div>
      </div>
    </GlassCard>
  )
}
