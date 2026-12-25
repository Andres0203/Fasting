// Reminders: keeps each device's push address and times, and wakes it with an empty push.
// The notification text is chosen on the device; nothing about health is stored or sent.
import { reminderDeviceSchema, reminderSyncSchema, type ReminderSync } from '../../fasting/src/data/schemas/reminders'

type Device = ReminderSync & { nextWater: number | null; nextWeekly?: number | null }
type Keys = { privateJwk: JsonWebKey; publicKey: string }
export type ReminderStorage = {
  get<T>(key: string): Promise<T | undefined>
  put(key: string, value: unknown): Promise<void>
  setAlarm(time: number): Promise<void>
  deleteAlarm(): Promise<void>
}

const maxDevices = 20
const subject = 'https://andres0203.github.io/Fasting/'
const base64url = (bytes: ArrayBuffer | Uint8Array) => {
  let binary = ''
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
const encode = (value: unknown) => base64url(new TextEncoder().encode(JSON.stringify(value)))

/** Minutes that the zone is ahead of UTC at an instant. */
function offset(instant: number, timezone: string) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: timezone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(instant).map(part => [part.type, Number(part.value)]))
  return (Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute) - Math.floor(instant / 60_000) * 60_000) / 60_000
}

/** The next instant after `after` that shows one of the local times. */
export function nextTime(times: readonly string[], timezone: string, after: number, weekday?: number) {
  let best: number | null = null
  const local = new Date(after + offset(after, timezone) * 60_000)
  for (const time of times) {
    const [hour, minute] = time.split(':').map(Number)
    for (let day = 0; day < (weekday === undefined ? 3 : 9); day++) {
      const wall = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() + day, hour, minute)
      if (weekday !== undefined && new Date(wall).getUTCDay() !== weekday) continue
      const instant = wall - offset(wall - offset(wall, timezone) * 60_000, timezone) * 60_000
      if (instant > after) {
        if (best === null || instant < best) best = instant
        break
      }
    }
  }
  return best
}

export class Reminders {
  private storage: ReminderStorage
  constructor(state: { storage: ReminderStorage }) { this.storage = state.storage }

  private async keys(): Promise<Keys> {
    const stored = await this.storage.get<Keys>('keys')
    if (stored) return stored
    const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']) as CryptoKeyPair
    const keys = {
      privateJwk: await crypto.subtle.exportKey('jwk', pair.privateKey) as JsonWebKey,
      publicKey: base64url(await crypto.subtle.exportKey('raw', pair.publicKey) as ArrayBuffer),
    }
    await this.storage.put('keys', keys)
    return keys
  }

  /** An empty push signed as this server (RFC 8292). Returns the push service's status. */
  private async push(endpoint: string) {
    const { privateJwk, publicKey } = await this.keys()
    const key = await crypto.subtle.importKey('jwk', privateJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'])
    const unsigned = `${encode({ typ: 'JWT', alg: 'ES256' })}.${encode({
      aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject,
    })}`
    const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(unsigned))
    try {
      const response = await fetch(endpoint, {
        method: 'POST', redirect: 'manual', signal: AbortSignal.timeout(10_000),
        headers: { TTL: '3600', Urgency: 'normal', Authorization: `vapid t=${unsigned}.${base64url(signature)}, k=${publicKey}` },
      })
      return response.status
    } catch {
      return 0
    }
  }

  private devices = async () => await this.storage.get<Device[]>('devices') ?? []

  private async keep(devices: Device[]) {
    await this.storage.put('devices', devices)
    const due = devices.flatMap(device => [device.nextWater, device.nextWeekly ?? null, device.fastEnd === null ? null : Date.parse(device.fastEnd)])
      .filter(value => value !== null)
    if (due.length) await this.storage.setAlarm(Math.min(...due))
    else await this.storage.deleteAlarm()
  }

  async fetch(request: Request | string, init?: RequestInit) {
    const call = new Request(request, init)
    const path = new URL(call.url).pathname
    const body = await call.json().catch(() => null)
    if (path === '/push/key') return Response.json({ key: (await this.keys()).publicKey })
    if (path === '/push/sync') {
      const input = reminderSyncSchema.safeParse(body)
      if (!input.success) return Response.json({ error: 'request' }, { status: 400 })
      const now = Date.now()
      // A fasting goal already passed is not announced late.
      const fastEnd = input.data.fastEnd && Date.parse(input.data.fastEnd) > now ? input.data.fastEnd : null
      // Room for a few people with a few installations each; the least recently updated goes first.
      const others = (await this.devices()).filter(device => device.endpoint !== input.data.endpoint).slice(1 - maxDevices)
      const nextWater = nextTime(input.data.water, input.data.timezone, now)
      const { weekly } = input.data
      const nextWeekly = weekly ? nextTime([weekly.time], input.data.timezone, now, weekly.weekday) : null
      await this.keep([...others, ...(nextWater === null && nextWeekly === null && fastEnd === null && !input.data.water.length ? []
        : [{ ...input.data, fastEnd, nextWater, nextWeekly }])])
      return Response.json({ ok: true })
    }
    const device = reminderDeviceSchema.safeParse(body)
    if (!device.success) return Response.json({ error: 'request' }, { status: 400 })
    if (path === '/push/off') {
      await this.keep((await this.devices()).filter(row => row.endpoint !== device.data.endpoint))
      return Response.json({ ok: true })
    }
    if (path === '/push/test') {
      const status = await this.push(device.data.endpoint)
      return status >= 200 && status < 300 ? Response.json({ ok: true })
        : Response.json({ error: 'push' }, { status: 502 })
    }
    return Response.json({ error: 'not_found' }, { status: 404 })
  }

  /**
   * The new schedule is stored before anything is sent: while a push is in flight other requests
   * run, and writing the old list afterwards would undo another device's changes.
   */
  async alarm() {
    const now = Date.now()
    const due: string[] = []
    await this.keep((await this.devices()).map(device => {
      const water = device.nextWater !== null && device.nextWater <= now + 30_000
      const fast = device.fastEnd !== null && Date.parse(device.fastEnd) <= now + 30_000
      // A long delay makes a water reminder pointless; it waits for the next one.
      const late = water && now - device.nextWater! > 30 * 60_000
      const review = device.nextWeekly != null && device.nextWeekly <= now + 30_000
      // The weekly invitation may arrive a few hours late, not days.
      if ((water && !late) || fast || (review && now - device.nextWeekly! < 6 * 3_600_000)) due.push(device.endpoint)
      return {
        ...device,
        nextWater: water ? nextTime(device.water, device.timezone, Math.max(now, device.nextWater!) + 30_000) : device.nextWater,
        fastEnd: fast ? null : device.fastEnd,
        nextWeekly: review ? nextTime([device.weekly!.time], device.timezone, now + 30_000, device.weekly!.weekday) : device.nextWeekly ?? null,
      }
    }))
    const gone = new Set<string>()
    for (const endpoint of due) {
      const status = await this.push(endpoint)
      if (status === 404 || status === 410) gone.add(endpoint)
    }
    if (gone.size) await this.keep((await this.devices()).filter(device => !gone.has(device.endpoint)))
  }
}
