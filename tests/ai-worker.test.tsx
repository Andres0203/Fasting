// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import worker, { Budget, type Env } from '../apps/ai-worker/src/index'

const origin = 'https://andres0203.github.io'
const code = 'codigo-de-prueba-largo'
const estimate = { items: [{ name: 'Arepa', portion: '1 unidad', kcalMin: 150, kcalMax: 250 }], assumptions: 'Sin aceite visible.', confidence: 'medium' }
const completed = (value: unknown, usage = { input_tokens: 1000, output_tokens: 500 }) => Response.json({
  status: 'completed', usage,
  output: [{ type: 'reasoning' }, { type: 'message', content: [{ type: 'output_text', text: JSON.stringify(value) }] }],
})

let spent: Map<string, unknown>
let env: Env
let provider: ReturnType<typeof vi.fn>

beforeEach(() => {
  spent = new Map()
  const budget = new Budget({ storage: { get: async <T,>(key: string) => spent.get(key) as T, put: async (key, value) => { spent.set(key, value) } } })
  env = {
    OPENAI_API_KEY: 'sk-test', ACCESS_CODE: code, ALLOWED_ORIGIN: origin, OPENAI_MODEL: 'modelo', OPENAI_BASE_URL: 'https://provider.test',
    MONTHLY_BUDGET_USD: '0.1', PRICE_INPUT_PER_MTOK: '2', PRICE_OUTPUT_PER_MTOK: '10', RESERVE_USD: '0.05',
    BUDGET: { idFromName: name => name, get: () => ({ fetch: (url, init) => budget.fetch(url, init) }) },
  }
  provider = vi.fn(async () => completed(estimate))
  vi.stubGlobal('fetch', provider)
})
afterEach(() => vi.unstubAllGlobals())

const call = (init: { code?: string; origin?: string; body?: unknown; method?: string } = {}) => worker.fetch(new Request('https://ai.test/analyze', {
  method: init.method ?? 'POST',
  headers: { Origin: init.origin ?? origin, Authorization: `Bearer ${init.code ?? code}` },
  body: init.method === 'OPTIONS' ? undefined : JSON.stringify(init.body ?? { image: 'data:image/jpeg;base64,AAAA', detail: '' }),
}), env)
const total = () => [...spent.values()][0]

it('devuelve la estimación, no guarda en el proveedor y ajusta el gasto a los tokens', async () => {
  const response = await call()
  expect(response.status).toBe(200)
  expect(response.headers.get('Access-Control-Allow-Origin')).toBe(origin)
  expect(await response.json()).toEqual(estimate)
  const [url, init] = provider.mock.calls[0] as [string, RequestInit]
  expect(url).toBe('https://provider.test/v1/responses')
  expect(JSON.parse(String(init.body))).toMatchObject({ store: false, model: 'modelo', text: { format: { strict: true } } })
  expect(total()).toBeCloseTo(0.007)
})

it('rechaza otro origen, un código distinto o sin configurar y peticiones inválidas sin gastar', async () => {
  expect((await call({ method: 'OPTIONS' })).status).toBe(204)
  expect((await call({ origin: 'https://otro.test' })).status).toBe(403)
  expect((await call({ code: 'equivocado' })).status).toBe(401)
  expect((await call({ body: { image: 'https://example.com/foto.jpg', detail: '' } })).status).toBe(400)
  env.ACCESS_CODE = ''
  expect((await call({ code: '' })).status).toBe(401)
  expect(provider).not.toHaveBeenCalled()
  expect(spent.size).toBe(0)
})

it('se detiene en el tope mensual, también con peticiones simultáneas', async () => {
  provider.mockImplementation(async () => { throw new Error('corte') })
  const statuses = (await Promise.all([call(), call(), call()])).map(response => response.status)
  expect(statuses.sort()).toEqual([429, 502, 502])
  expect(provider).toHaveBeenCalledTimes(2)
  expect(total()).toBeCloseTo(0.1)
})

it('libera la reserva si el proveedor rechaza y no entrega resultados incompletos o mal formados', async () => {
  provider.mockResolvedValueOnce(new Response('{}', { status: 401 }))
  expect((await call()).status).toBe(502)
  expect(total()).toBe(0)
  for (const bad of [
    Response.json({ status: 'incomplete' }),
    completed({ ...estimate, items: [{ name: 'x', portion: '', kcalMin: 9, kcalMax: 1 }] }, { input_tokens: 0, output_tokens: 0 }),
  ]) {
    spent.clear()
    provider.mockResolvedValueOnce(bad)
    const response = await call()
    expect([response.status, await response.json()]).toEqual([502, { error: 'incomplete' }])
  }
})
