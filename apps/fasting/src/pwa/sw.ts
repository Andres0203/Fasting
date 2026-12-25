import { createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching'
import type { PrecacheEntry } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'
import { appBase, shellPaths } from '../shell-paths'

type Waitable = { waitUntil(work: Promise<unknown>): void }
declare const self: {
  __WB_MANIFEST: Array<string | PrecacheEntry>
  registration: ServiceWorkerRegistration
  clients: { matchAll(options: { type: 'window' }): Promise<{ focus(): Promise<unknown> }[]>; openWindow(url: string): Promise<unknown> }
  addEventListener(type: 'push', listener: (event: Waitable) => void): void
  addEventListener(type: 'notificationclick', listener: (event: Waitable & { notification: Notification }) => void): void
}

precacheAndRoute(self.__WB_MANIFEST)
registerRoute(new NavigationRoute(createHandlerBoundToURL(`${appBase}index.html`), {
  allowlist: shellPaths.map(
    (path) => new RegExp('^' + path + (path === appBase ? '' : '/?') + '(?:\\?|$)'),
  ),
}))

// Let the browser wait for every client of the outgoing worker. Do not claim
// uncontrolled documents or accept messages that would bypass this barrier.

// Reminders arrive empty. The text is chosen here from the schedule this device saved.
self.addEventListener('push', event => {
  event.waitUntil((async () => {
    const saved = await (await caches.open('ritmo-reminders')).match(`${appBase}reminders.json`)
    const schedule = saved ? await saved.json().catch(() => null) as { fastEnd?: string | null; water?: string[]; weekly?: { weekday: number; time: string } } | null : null
    const fasting = !!schedule?.fastEnd && Math.abs(Date.now() - Date.parse(schedule.fastEnd)) < 15 * 60_000
    const now = new Date()
    const weekly = schedule?.weekly
    const review = !!weekly && weekly.weekday === now.getDay()
      && Math.abs(now.getHours() * 60 + now.getMinutes() - (Number(weekly.time.slice(0, 2)) * 60 + Number(weekly.time.slice(3, 5)))) < 30
    const body = fasting ? 'Tu ayuno llegó a la duración que elegiste. Puedes finalizar cuando quieras.'
      : review ? 'Si te apetece, mira cómo te fue la semana.'
      : schedule?.water?.length ? 'Un vaso de agua, si te apetece.' : 'Tus avisos funcionan.'
    // Every push must show something, or the phone withdraws the permission.
    await self.registration.showNotification('Ritmo', { body, tag: fasting ? 'fast' : review ? 'week' : 'water', icon: `${appBase}icons/ritmo-192.png` })
  })())
})

self.addEventListener('notificationclick', event => {
  event.notification.close()
  event.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: 'window' })
    await (open ? open.focus() : self.clients.openWindow(appBase))
  })())
})
