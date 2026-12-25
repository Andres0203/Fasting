import { useState, type MouseEventHandler } from 'react'
import { GlassCard, PrimaryButton, SecondaryButton } from '../../../../packages/shared-ui/components'
import { accessories, personalities, scenes, type Accessory, type Personality, type Scene } from '../data/schemas/life'
import { achievements } from '../domain/life/achievements'
import { weekOf } from '../domain/life/constancy'
import { gardenItems, needLabel, sceneLevels, stageLevels, stages } from '../domain/life/garden'
import { dismissable, sources } from '../domain/life/insights'
import { accessoryLevels, dailyXpLimit, rules } from '../domain/life/rules'
import { ConfirmDialog, Section } from '../journal/EntryList'
import { dayLabel } from '../journal/PeriodTabs'
import type { ApplyAppearance } from '../journal/useDisplay'
import { profilePaths } from '../shell-paths'
import { Companion } from './characters'
import { Garden } from './Garden'
import { useLife, type Life } from './useLife'

const personalityLabels: Record<Personality, string> = {
  calm: 'Tranquila', playful: 'Divertida', direct: 'Directa', minimal: 'Minimalista',
}
const accessoryLabels: Record<Accessory, string> = { none: 'Sin accesorio', leaf: 'Hoja', scarf: 'Bufanda', flower: 'Flor', glasses: 'Gafas', hat: 'Sombrero' }
const sceneLabels: Record<Scene, string> = { day: 'Día', sunset: 'Atardecer', night: 'Noche' }

function Reflection({ life }: { life: Life }) {
  const saved = life.state!.reflection
  const [wentWell, setWentWell] = useState(saved?.wentWell ?? '')
  const [next, setNext] = useState(saved?.next ?? '')
  const [notice, setNotice] = useState('')
  return (
    <form className="space-y-3" noValidate aria-label="Reflexión semanal" onSubmit={event => {
      event.preventDefault()
      if (!wentWell.trim() && !next.trim()) { setNotice('Escribe algo en cualquiera de las dos.'); return }
      void life.write(store => store.reflect(weekOf(life.today), wentWell, next)).then(done => setNotice(done ? 'Reflexión guardada.' : ''))
    }}>
      <label className="profile-field">¿Qué te funcionó esta semana?
        <textarea rows={2} maxLength={600} value={wentWell} onChange={event => { setWentWell(event.target.value); setNotice('') }} />
      </label>
      <label className="profile-field">¿Qué te gustaría probar?
        <textarea rows={2} maxLength={600} value={next} onChange={event => { setNext(event.target.value); setNotice('') }} />
      </label>
      <SecondaryButton type="submit">Guardar reflexión</SecondaryButton>
      {notice && <p role="status">{notice}</p>}
    </form>
  )
}

export default function LifeRoute({ applyAppearance, navigate }: { applyAppearance: ApplyAppearance; navigate: MouseEventHandler<HTMLAnchorElement> }) {
  const life = useLife(applyAppearance)
  const [restarting, setRestarting] = useState(false)
  const { state, message } = life
  const back = <a className="button button-secondary" href={profilePaths.home} onClick={navigate}>Volver a Perfil</a>
  if (!state || !message) {
    return <GlassCard className="space-y-3">{life.error ? <p role="alert">{life.error}</p> : <p>Abriendo Ritmo Life…</p>}{back}</GlassCard>
  }
  const { settings, constancy, habits, garden } = state
  const toggle = (
    <label className="choice">
      <input type="checkbox" checked={settings.enabled} onChange={() => void life.write(store => store.settings({ enabled: !settings.enabled }))} />
      Activar Ritmo Life
    </label>
  )
  if (!settings.enabled) {
    return (
      <GlassCard className="space-y-3">
        {life.error && <p role="alert">{life.error}</p>}
        <p>Está apagado: no hay compañero, experiencia ni mensajes. Tus registros y todas las demás funciones siguen igual.</p>
        {toggle}
        {back}
      </GlassCard>
    )
  }

  return (
    <>
      {life.error && <p role="alert">{life.error}</p>}
      <GlassCard className="space-y-3 life-hero" aria-labelledby="companion-heading">
        <h2 id="companion-heading">Tu compañero</h2>
        <div className="habitat">
          <Garden stage={garden.stage} items={garden.items} scene={settings.scene} still={!settings.animations} />
          <Companion character={settings.character} mood={message.mood} accessory={settings.accessory} holding={garden.stage === 0} still={!settings.animations} touch />
        </div>
        <p>{message.text}</p>
        {message.insight && <p className="text-muted">{sources[message.insight.kind]}</p>}
        {message.insight && dismissable(message.insight.id) && (
          <button type="button" className="life-less" onClick={() => void life.write(store => store.quiet(message.insight!.id, life.today))}>
            Menos avisos así
          </button>
        )}
        <p className="hero-figure deficit">Nivel {state.level} <span>{state.xp} XP en total · hoy {state.todayXp}</span></p>
        <div className="goal-track" role="progressbar" aria-label={`Experiencia del nivel ${state.level}`}
          aria-valuemin={0} aria-valuemax={state.span} aria-valuenow={state.into}>
          <div style={{ width: `${Math.round(state.into / state.span * 100)}%` }} />
        </div>
        <p className="text-muted">Faltan {state.span - state.into} XP para el nivel {state.level + 1}.</p>
      </GlassCard>

      <GlassCard className="space-y-3" aria-labelledby="garden-heading">
        <h2 id="garden-heading">Tu jardín</h2>
        <p>Etapa <strong>{stages[garden.stage]}</strong>{garden.stage + 1 < stages.length
          ? `. ${stages[garden.stage + 1]} llega en el nivel ${stageLevels[garden.stage + 1]}.` : '. Ha florecido por completo.'}</p>
        {garden.next && <p className="text-muted">Lo siguiente puede ser: {garden.next.title.toLowerCase()}, {needLabel(garden.next.need)}.</p>}
        <label className="profile-field">Escenario
          <select value={settings.scene} onChange={event => void life.write(store => store.settings({ scene: event.target.value as Scene }))}>
            {scenes.map(key => {
              const open = key === 'day' || state.unlocked.has(`scene:${key}`)
              return <option key={key} value={key} disabled={!open}>{sceneLabels[key]}{!open && ` (nivel ${sceneLevels[key]})`}</option>
            })}
          </select>
        </label>
        <Section title="Todo lo que puede crecer">{() => (
          <ul className="blocks" aria-label="Elementos del jardín">
            {gardenItems.map(row => (
              <li key={row.id}><p className="font-medium">{row.title}</p>
                <p className="text-muted">{garden.items.includes(row.id) ? 'Ya está en tu jardín.' : `Aparece ${needLabel(row.need)}.`}</p></li>
            ))}
          </ul>
        )}</Section>
      </GlassCard>

      <GlassCard className="space-y-3" aria-labelledby="constancy-heading">
        <h2 id="constancy-heading">Constancia</h2>
        <p><strong>{constancy.done}</strong> de {constancy.target} días esta semana{constancy.met ? '. ¡Cumplida!' : '.'}</p>
        <ul className="week" aria-label="Esta semana">
          {constancy.days.map((day, index) => {
            const label = `${dayLabel(day.date)}: ${day.active ? 'con registros' : day.pause === 'rest' ? 'descanso'
              : day.pause === 'special' ? 'jornada especial' : day.future ? 'por venir' : 'sin registros'}`
            return (
              <li key={day.date} aria-label={label} title={label} className={day.active ? 'active' : day.pause ? 'paused' : ''}>
                <span aria-hidden="true">{'LMXJVSD'[index]}</span>
              </li>
            )
          })}
        </ul>
        <p className="text-muted">Semanas cumplidas en total: {constancy.weeksMet}. Días con registros en los últimos 30: {constancy.month}.</p>
        <p className="text-muted">Últimos 7 días: {habits.meals} comidas, {habits.activity} días de actividad, {habits.hydration} con tu meta de líquidos.</p>
        <div className="flex flex-wrap gap-2">
          {(['rest', 'special'] as const).map(reason => (
            <SecondaryButton key={reason} aria-pressed={constancy.today === reason}
              onClick={() => void life.write(store => store.pause(life.today, constancy.today === reason ? null : reason))}>
              {reason === 'rest' ? 'Hoy descanso' : 'Hoy es un día distinto'}
            </SecondaryButton>
          ))}
        </div>
        <label className="profile-field">Mi meta: días por semana
          <select value={settings.weeklyGoal} onChange={event => void life.write(store => store.settings({ weeklyGoal: Number(event.target.value) }))}>
            {[1, 2, 3, 4, 5, 6, 7].map(value => <option key={value} value={value}>{value}</option>)}
          </select>
        </label>
        <Section title="Reflexión de la semana">{() => (
          <>
            <p>Esta semana: {state.week.meals} comidas registradas, {state.week.plans} planificadas, {state.week.activity} días
              de actividad y {state.week.hydration} con tu meta de líquidos.</p>
            <Reflection life={life} />
          </>
        )}</Section>
      </GlassCard>

      <GlassCard className="space-y-3" aria-labelledby="achievements-heading">
        <h2 id="achievements-heading">Logros</h2>
        <ul className="blocks" aria-label="Conseguidos">
          {achievements.filter(row => state.unlocked.has(row.id)).map(row => (
            <li key={row.id}><p className="font-medium">{row.title}</p><p>{row.detail}</p></li>
          ))}
        </ul>
        {!achievements.some(row => state.unlocked.has(row.id)) && <p>El primero llega con tu primer registro.</p>}
        <Section title="Por conseguir">{() => (
          <ul className="blocks" aria-label="Por conseguir">
            {achievements.filter(row => !state.unlocked.has(row.id)).map(row => (
              <li key={row.id}><p className="font-medium">{row.title}</p><p>{row.detail}</p>
                <p className="text-muted">Llevas {Math.min(state.stats[row.stat], row.need)} de {row.need}.</p></li>
            ))}
          </ul>
        )}</Section>
      </GlassCard>

      <GlassCard className="space-y-3" aria-labelledby="custom-heading">
        <h2 id="custom-heading">A tu gusto</h2>
        <label className="profile-field">Personalidad
          <select value={settings.personality} onChange={event => void life.write(store => store.settings({ personality: event.target.value as Personality }))}>
            {personalities.map(key => <option key={key} value={key}>{personalityLabels[key]}</option>)}
          </select>
        </label>
        <label className="profile-field">Accesorio
          <select value={settings.accessory} onChange={event => void life.write(store => store.settings({ accessory: event.target.value as Accessory }))}>
            {accessories.map(key => {
              const open = key === 'none' || state.unlocked.has(`accessory:${key}`)
              return <option key={key} value={key} disabled={!open}>{accessoryLabels[key]}{!open && ` (nivel ${accessoryLevels[key]})`}</option>
            })}
          </select>
        </label>
        <label className="choice">
          <input type="checkbox" checked={settings.animations} onChange={() => void life.write(store => store.settings({ animations: !settings.animations }))} />
          Animaciones
        </label>
        {toggle}
        <Section title="Cómo se gana experiencia">{() => (
          <>
            <ul className="blocks" aria-label="Reglas">
              {Object.entries(rules).map(([id, rule]) => (
                <li key={id}><p>{rule.label}: {rule.xp} XP{rule.perDay > 1 ? `, hasta ${rule.perDay} al día` : ''}.</p></li>
              ))}
            </ul>
            <p className="text-muted">Máximo {dailyXpLimit} XP al día. Nunca se premia pesar menos, ayunar más, comer menos ni saltarse
              comidas, y la inactividad no quita nada. Sale de lo que ya registras; si borras un registro, su experiencia se
              descuenta, pero los logros conseguidos se quedan.</p>
          </>
        )}</Section>
        <SecondaryButton onClick={() => setRestarting(true)}>Reiniciar Ritmo Life</SecondaryButton>
        {back}
      </GlassCard>
      {restarting && <ConfirmDialog title="¿Reiniciar Ritmo Life?"
        detail="Se borran experiencia, logros, accesorios, descansos y reflexiones. Tus comidas y demás registros no se tocan."
        keepLabel="Conservar" confirmLabel="Sí, reiniciar" keep={() => setRestarting(false)} confirm={() => {
          setRestarting(false)
          void life.write(store => store.restart())
        }} />}
    </>
  )
}
