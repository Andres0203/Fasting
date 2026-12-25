import { appBase } from '../../shell-paths'
import { loadCamera } from '../../journal/meal-camera'
import { openFastingPreview } from '../fasting/preview'
import { loadSettings, settingsKey, waterTimes, type ReminderSettings } from './settings'

const sentKey = 'ritmo-reminders-sent'
/** Read by the service worker to word the notification. */
const scheduleCache = 'ritmo-reminders'

export const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

async function call(path: string, body: unknown) {
  const config = loadCamera()
  if (!config) throw new Error('Activa primero la cámara en Comidas: usa el mismo servidor y código.')
  const response = await fetch(`${config.url}${path}`, {
    method: 'POST', body: JSON.stringify(body), signal: AbortSignal.timeout(20_000),
    headers: { Authorization: `Bearer ${config.code}`, 'Content-Type': 'application/json' },
  }).catch(() => null)
  if (!response?.ok) {
    throw new Error(response?.status === 401 ? 'El código de acceso no coincide con el del servidor.'
      : response?.status === 404 ? 'El servidor todavía no tiene esta función: hay que publicarlo de nuevo.'
        : 'No se pudo conectar con el servidor. Inténtalo más tarde.')
  }
  return response.json() as Promise<{ key?: string }>
}

const subscription = async () => (await navigator.serviceWorker.ready).pushManager.getSubscription()

async function fastEnd() {
  const store = await openFastingPreview()
  try {
    const { active } = await store.read()
    return active ? new Date(Date.parse(active.startedAt) + active.targetMinutes * 60_000).toISOString() : null
  } finally {
    store.close()
  }
}

/** Sends the schedule if it changed. Safe to call often; does nothing until reminders are on. */
export async function syncReminders(force = false) {
  const settings = loadSettings()
  if (!settings || !supported() || !loadCamera()) return
  const current = await subscription()
  if (!current) return
  const schedule = {
    endpoint: current.endpoint,
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    water: waterTimes(settings),
    fastEnd: settings.fast ? await fastEnd() : null,
    ...(settings.weekly ? { weekly: { weekday: settings.weekday, time: settings.weeklyTime } } : {}),
  }
  const text = JSON.stringify(schedule)
  if (!force && localStorage.getItem(sentKey) === text) return
  if (globalThis.caches) {
    await (await caches.open(scheduleCache)).put(`${appBase}reminders.json`, new Response(text))
  }
  await call('/push/sync', schedule)
  localStorage.setItem(sentKey, text)
}

const bytes = (base64url: string) => Uint8Array.from(atob(base64url.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0))

/** Must run from a tap: the phone only asks for permission then. */
export async function enableReminders(settings: ReminderSettings) {
  if (await Notification.requestPermission() !== 'granted') {
    throw new Error('Sin permiso de notificaciones. Actívalo en los ajustes del teléfono para Ritmo.')
  }
  const registration = await navigator.serviceWorker.ready
  if (!await registration.pushManager.getSubscription()) {
    const { key } = await call('/push/key', {})
    await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key!) })
  }
  localStorage.setItem(settingsKey, JSON.stringify(settings))
  await syncReminders(true)
}

export async function testReminder() {
  const current = await subscription()
  if (!current) throw new Error('Activa primero los avisos.')
  await call('/push/test', { endpoint: current.endpoint })
}

export async function disableReminders() {
  const current = supported() ? await subscription() : null
  if (current) {
    await call('/push/off', { endpoint: current.endpoint })
    await current.unsubscribe()
  }
  localStorage.removeItem(settingsKey)
  localStorage.removeItem(sentKey)
}
