// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import worker, { type Env } from '../apps/ai-worker/src/index'
import { nextTime, Reminders, type ReminderStorage } from '../apps/ai-worker/src/reminders'
import { defaultSettings, waterTimes } from '../apps/fasting/src/domain/reminders/settings'

const origin = 'https://andres0203.github.io'
const code = 'codigo-de-prueba-largo'
const endpoint = 'https://web.push.apple.com/abc'
const at = (value: string) => Date.parse(value)

let values: Map<string, unknown>
let alarm: number | null
let server: Reminders
let env: Env
let push: ReturnType<typeof vi.fn>

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(at('2030-01-10T14:30:00Z'))
  values = new Map()
  alarm = null
  const storage: ReminderStorage = {
    get: async <T,>(key: string) => structuredClone(values.get(key)) as T,
    put: async (key, value) => { values.set(key, structuredClone(value)) },
    setAlarm: async time => { alarm = time },
    deleteAlarm: async () => { alarm = null },
  }
  server = new Reminders({ storage })
  env = {
    ACCESS_CODE: code, ALLOWED_ORIGIN: origin,
    REMINDERS: { idFromName: (name: string) => name, get: () => ({ fetch: (url: string, init?: RequestInit) => server.fetch(url, init) }) },
  } as unknown as Env
  push = vi.fn(async () => new Response(null, { status: 201 }))
  vi.stubGlobal('fetch', push)
})
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

const post = (path: string, body: unknown, access = code) => worker.fetch(new Request(`https://ai.test${path}`, {
  method: 'POST', headers: { Origin: origin, Authorization: `Bearer ${access}` }, body: JSON.stringify(body),
}), env)
const schedule = { endpoint, timezone: 'America/Bogota', water: ['08:00', '10:00'], fastEnd: '2030-01-10T14:45:00.000Z' }

it('calcula las horas locales y la ventana de agua', () => {
  // 14:30 UTC is 09:30 in Bogota.
  expect(nextTime(['08:00', '10:00'], 'America/Bogota', Date.now())).toBe(at('2030-01-10T15:00:00Z'))
  expect(nextTime(['08:00'], 'America/Bogota', Date.now())).toBe(at('2030-01-11T13:00:00Z'))
  expect(nextTime(['02:30'], 'Europe/Madrid', at('2030-03-30T23:00:00Z'))).toBeGreaterThan(at('2030-03-30T23:00:00Z'))
  expect(waterTimes({ ...defaultSettings, water: true, every: 4 })).toEqual(['08:00', '12:00', '16:00', '20:00'])
  expect(waterTimes({ ...defaultSettings, water: true, from: '22:00', to: '02:00' })).toEqual(['22:00', '00:00', '02:00'])
  expect(waterTimes(defaultSettings)).toEqual([])
})

it('exige el código y solo acepta servicios de avisos conocidos', async () => {
  expect((await post('/push/sync', schedule, 'equivocado')).status).toBe(401)
  for (const bad of ['https://atacante.test/x', 'http://web.push.apple.com/x']) {
    expect((await post('/push/sync', { ...schedule, endpoint: bad })).status).toBe(400)
    expect((await post('/push/test', { endpoint: bad })).status).toBe(400)
  }
  expect((await post('/push/sync', { ...schedule, weight: 70 })).status).toBe(400)
  expect(push).not.toHaveBeenCalled()
  expect(values.has('devices')).toBe(false)
})

it('avisa a la hora sin contenido, firma la petición y programa el siguiente', async () => {
  const key = await (await post('/push/key', {})).json() as { key: string }
  expect((await post('/push/sync', schedule)).status).toBe(200)
  expect(alarm).toBe(at('2030-01-10T14:45:00Z'))
  vi.setSystemTime(alarm!)
  await server.alarm()
  expect(alarm).toBe(at('2030-01-10T15:00:00Z'))
  expect(push).toHaveBeenCalledTimes(1)
  const [url, init] = push.mock.calls[0] as [string, RequestInit]
  expect(url).toBe(endpoint)
  expect(init.body).toBeUndefined()
  const [, token, publicKey] = /^vapid t=([^,]+), k=(.+)$/.exec((init.headers as Record<string, string>).Authorization)!
  expect(publicKey).toBe(key.key)
  const [header, claims, signature] = token.split('.')
  expect(JSON.parse(atob(claims))).toMatchObject({ aud: 'https://web.push.apple.com', sub: 'https://andres0203.github.io/Fasting/' })
  const verifier = await crypto.subtle.importKey('raw', Buffer.from(publicKey, 'base64url'), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
  expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, verifier, Buffer.from(signature, 'base64url'),
    new TextEncoder().encode(`${header}.${claims}`))).toBe(true)

  vi.setSystemTime(alarm!)
  await server.alarm()
  expect(push).toHaveBeenCalledTimes(2)
  expect(alarm).toBe(at('2030-01-11T13:00:00Z'))
})

it('olvida el teléfono que ya no existe o que desactiva los avisos', async () => {
  await post('/push/sync', schedule)
  push.mockResolvedValue(new Response(null, { status: 410 }))
  vi.setSystemTime(alarm!)
  await server.alarm()
  expect(values.get('devices')).toEqual([])
  expect(alarm).toBeNull()
  await post('/push/sync', schedule)
  expect((await post('/push/off', { endpoint })).status).toBe(200)
  expect(values.get('devices')).toEqual([])
  expect((await post('/push/test', { endpoint })).status).toBe(502)
})

it('no deshace lo que otro teléfono cambia mientras se envía un aviso', async () => {
  const other = 'https://web.push.apple.com/otro'
  await post('/push/sync', schedule)
  push.mockImplementationOnce(async () => {
    // Arrives while the first device's push is still in flight.
    await post('/push/sync', { ...schedule, endpoint: other })
    return new Response(null, { status: 201 })
  })
  vi.setSystemTime(alarm!)
  await server.alarm()
  expect((values.get('devices') as { endpoint: string }[]).map(row => row.endpoint)).toEqual([endpoint, other])

  push.mockImplementationOnce(async () => {
    await post('/push/off', { endpoint: other })
    return new Response(null, { status: 410 })
  })
  vi.setSystemTime(alarm!)
  await server.alarm()
  expect(values.get('devices')).toEqual([])
})

it('la invitación semanal es opcional, cae en el día elegido y se repite cada semana', async () => {
  // 2030-01-10 is a Thursday; 18:00 on Sunday in Bogota.
  const sunday = at('2030-01-13T23:00:00Z')
  expect(nextTime(['18:00'], 'America/Bogota', Date.now(), 0)).toBe(sunday)
  await post('/push/sync', { ...schedule, water: [], fastEnd: null, weekly: { weekday: 0, time: '18:00' } })
  expect(alarm).toBe(sunday)
  vi.setSystemTime(sunday)
  await server.alarm()
  expect(push).toHaveBeenCalledTimes(1)
  expect(alarm).toBe(sunday + 7 * 86_400_000)
  expect((await post('/push/sync', { ...schedule, weekly: { weekday: 7, time: '18:00' } })).status).toBe(400)
})
