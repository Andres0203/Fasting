import { useState } from 'react'
import { GlassCard, PrimaryButton, SecondaryButton } from '../../../../packages/shared-ui/components'
import { defaultSettings, loadSettings, waterTimes } from '../domain/reminders/settings'
import { disableReminders, enableReminders, supported, testReminder } from '../domain/reminders/sync'
import { loadCamera } from '../journal/meal-camera'

export default function RemindersCard() {
  const [active, setActive] = useState(() => loadSettings() !== null)
  const [value, setValue] = useState(() => loadSettings() ?? defaultSettings)
  const [working, setWorking] = useState(false)
  const [notice, setNotice] = useState('')
  const [problem, setProblem] = useState('')

  async function run(task: () => Promise<void>, done: string) {
    if (working) return
    setWorking(true)
    setNotice('')
    setProblem('')
    try {
      await task()
      setNotice(done)
    } catch (error) {
      setProblem((error as Error).message)
    }
    setWorking(false)
  }

  const times = waterTimes(value)
  return (
    <GlassCard className="space-y-3" aria-labelledby="reminders-heading">
      <h2 id="reminders-heading">Recordatorios</h2>
      {!supported() ? <p>Para recibir avisos en iPhone, añade Ritmo a la pantalla de inicio y ábrela desde ese icono.</p>
        : !loadCamera() ? <p>Para recibir avisos, activa primero la cámara en Comidas: usa el mismo servidor.</p> : (
          <form className="space-y-3" noValidate aria-label="Avisos" onSubmit={event => {
            event.preventDefault()
            void run(async () => { await enableReminders(value); setActive(true) }, 'Avisos guardados.')
          }}>
            <label className="choice">
              <input type="checkbox" checked={value.water} onChange={event => setValue({ ...value, water: event.target.checked })} />
              Tomar agua
            </label>
            {value.water && (
              <>
                <label className="profile-field">Desde
                  <input type="time" value={value.from} onChange={event => setValue({ ...value, from: event.target.value })} />
                </label>
                <label className="profile-field">Hasta
                  <input type="time" value={value.to} onChange={event => setValue({ ...value, to: event.target.value })} />
                </label>
                <label className="profile-field">Cada
                  <select value={value.every} onChange={event => setValue({ ...value, every: Number(event.target.value) })}>
                    {[1, 2, 3, 4].map(hours => <option key={hours} value={hours}>{hours === 1 ? '1 hora' : `${hours} horas`}</option>)}
                  </select>
                </label>
                <p className="text-muted">{times.length} avisos al día: {times.join(', ')}</p>
              </>
            )}
            <label className="choice">
              <input type="checkbox" checked={value.fast} onChange={event => setValue({ ...value, fast: event.target.checked })} />
              Cuando el ayuno llegue a la duración elegida
            </label>
            <label className="choice">
              <input type="checkbox" checked={value.weekly} onChange={event => setValue({ ...value, weekly: event.target.checked })} />
              Invitación semanal a mirar cómo te fue
            </label>
            {value.weekly && (
              <>
                <label className="profile-field">Día
                  <select value={value.weekday} onChange={event => setValue({ ...value, weekday: Number(event.target.value) })}>
                    {['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']
                      .map((label, day) => <option key={label} value={day}>{label}</option>)}
                  </select>
                </label>
                <label className="profile-field">Hora
                  <input type="time" value={value.weeklyTime} onChange={event => setValue({ ...value, weeklyTime: event.target.value })} />
                </label>
              </>
            )}
            <p className="text-muted">Tu servidor guardará la dirección de avisos de este teléfono y las horas. El aviso
              no lleva datos de salud y puede llegar con algunos minutos de diferencia.</p>
            <div className="flex flex-wrap gap-2">
              <PrimaryButton type="submit" disabled={working || (!value.water && !value.fast && !value.weekly)}>
                {active ? 'Guardar avisos' : 'Activar avisos'}
              </PrimaryButton>
              {active && <SecondaryButton disabled={working} onClick={() => void run(testReminder, 'Aviso de prueba enviado.')}>
                Enviar prueba
              </SecondaryButton>}
              {active && <SecondaryButton disabled={working} onClick={() => void run(async () => {
                await disableReminders()
                setActive(false)
              }, 'Avisos desactivados.')}>Desactivar</SecondaryButton>}
            </div>
          </form>
        )}
      {notice && <p role="status">{notice}</p>}
      {problem && <p role="alert">{problem}</p>}
    </GlassCard>
  )
}
