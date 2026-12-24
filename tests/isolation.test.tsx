// @vitest-environment node
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import worker, { type Env } from '../apps/ai-worker/src/index'
import { matchingMeals } from '../apps/fasting/src/domain/journal/known-meals'
import { estimateContext, patternsContext, photoContext, recipesContext } from '../apps/fasting/src/domain/ai/context'
import { openJournalPreview } from '../apps/fasting/src/domain/journal/preview'
import { openKitchenPreview } from '../apps/fasting/src/domain/kitchen/preview'

const origin = 'https://andres0203.github.io'
const code = 'codigo-compartido-de-prueba'
const time = Date.parse('2026-01-20T12:00:00.000Z')

// Deliberately contradictory and invented.
const people = {
  A: { diet: 'omnivore', likes: 'carne, arroz', dislikes: 'brócoli', allergies: 'lactosa', pantry: 'Carne molida', meal: 'Carne con arroz', hour: '23' },
  B: { diet: 'vegetarian', likes: 'brócoli, lentejas', dislikes: 'carne', allergies: '', pantry: 'Lentejas', meal: 'Brócoli con lentejas', hour: '14' },
} as const
type Who = keyof typeof people
const devices = { A: new IDBFactory(), B: new IDBFactory() }
const use = (who: Who) => vi.stubGlobal('indexedDB', devices[who])
/** Words that only one of the two ever wrote or chose. */
const only = { A: ['Carne molida', 'Carne con arroz', 'lactosa', 'omnivore'], B: ['Lentejas', 'Brócoli con lentejas', 'vegetarian'] }

beforeEach(() => vi.stubGlobal('IDBKeyRange', IDBKeyRange))
afterEach(() => vi.unstubAllGlobals())

async function seed(who: Who) {
  use(who)
  const person = people[who]
  const journal = await openJournalPreview(() => time)
  for (const day of ['17', '18', '19']) {
    await journal.save({ kind: 'meal', type: 'dinner', description: person.meal, portion: null, kcalMin: null, kcalMax: null,
      at: `2026-01-${day}T${person.hour}:00:00.000Z`, notes: null }, null)
  }
  journal.close()
  const kitchen = await openKitchenPreview(() => time)
  await kitchen.saveTastes({ kind: 'tastes', diet: person.diet, likes: person.likes, dislikes: person.dislikes, allergies: person.allergies, excluded: '' })
  await kitchen.save({ kind: 'pantry', name: person.pantry, quantity: '', place: 'pantry' })
  await kitchen.save({ kind: 'cooked', title: `Plato de ${person.pantry}`, date: '2026-01-19', ingredients: [person.pantry],
    rating: 'liked', satiety: null, minutes: null, changes: '' })
  await kitchen.answer('like', person.pantry, 'confirmed')
  kitchen.close()
}

/** What each person's device would send, built by the same code as the screens. */
async function requests(who: Who) {
  use(who)
  const journal = await openJournalPreview(() => time)
  const { entries } = await journal.read()
  journal.close()
  const kitchen = await openKitchenPreview(() => time)
  const records = await kitchen.read()
  kitchen.close()
  return {
    '/recipes': recipesContext(records, entries, 'dinner', false, '2026-01-20'),
    '/patterns': patternsContext(entries, [], '2026-01-20'),
    '/estimate': estimateContext(people[who].meal, ''),
    '/analyze': photoContext(`data:image/jpeg;base64,${btoa(`foto ${who}`)}`, `detalle ${who}`),
  }
}

const results: Record<string, (tag: string) => unknown> = {
  recipes: tag => ({ recipes: [], note: tag }),
  patterns: tag => ({ patterns: [], limits: tag }),
  meal_estimate: tag => ({ items: [], assumptions: tag, confidence: 'low' }),
}
type Sent = { store: boolean; input: unknown; text: { format: { name: string } } } & Record<string, unknown>
const owner = (body: Sent): Who => {
  const content = JSON.stringify(body.input)
  return only.A.some(word => content.includes(word)) || content.includes('detalle A') ? 'A' : 'B'
}

it('A→B→A, en paralelo, con errores y fuera de orden: cada envío y respuesta es de quien lo pidió', async () => {
  await seed('A'); await seed('B')
  const sent: Sent[] = []
  const waiting: (() => void)[] = []
  let failures = 0
  let held = false
  vi.stubGlobal('fetch', vi.fn(async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body)) as Sent
    sent.push(body)
    if (failures > 0) { failures--; return new Response('{}', { status: 500 }) }
    if (held) await new Promise<void>(done => waiting.push(done))
    const tag = `para ${owner(body)}`
    return Response.json({ status: 'completed', usage: { input_tokens: 10, output_tokens: 10 },
      output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify(results[body.text.format.name](tag)) }] }] })
  }))
  const spent = new Map<string, unknown>()
  const env = {
    ACCESS_CODE: code, ALLOWED_ORIGIN: origin, OPENAI_API_KEY: 'sk-prueba', OPENAI_BASE_URL: 'https://proveedor.test',
    OPENAI_MODEL: 'modelo', MONTHLY_BUDGET_USD: '10', RESERVE_USD: '0.05', PRICE_INPUT_PER_MTOK: '2', PRICE_OUTPUT_PER_MTOK: '10',
    BUDGET: { idFromName: (name: string) => name, get: () => ({ fetch: async (_url: string, init?: RequestInit) => {
      const change = JSON.parse(String(init!.body))
      spent.set(change.month, (Number(spent.get(change.month) ?? 0)) + change.amount)
      return Response.json({ ok: true })
    } }) },
  } as unknown as Env
  const ask = async (who: Who, path: keyof Awaited<ReturnType<typeof requests>>, body: unknown) => {
    const response = await worker.fetch(new Request(`https://ai.test${path}`, {
      method: 'POST', headers: { Origin: origin, Authorization: `Bearer ${code}` }, body: JSON.stringify(body),
    }), env)
    return { who, status: response.status, body: await response.text() }
  }
  const all = { A: await requests('A'), B: await requests('B') }
  const paths = Object.keys(all.A) as (keyof typeof all.A)[]

  const consecutive = []
  for (const who of ['A', 'B', 'A'] as const) for (const path of paths) consecutive.push(await ask(who, path, all[who][path]))

  failures = 1
  expect((await ask('A', '/recipes', all.A['/recipes'])).status).toBe(502)
  consecutive.push(await ask('B', '/recipes', all.B['/recipes']), await ask('A', '/recipes', all.A['/recipes']))

  held = true
  const pending = (['A', 'B'] as const).flatMap(who => paths.map(path => ask(who, path, all[who][path])))
  await vi.waitFor(() => expect(waiting).toHaveLength(8))
  for (const release of waiting.reverse()) release()

  for (const answer of [...consecutive, ...await Promise.all(pending)]) {
    expect(answer.status).toBe(200)
    expect(answer.body).toContain(`para ${answer.who}`)
    expect(answer.body).not.toContain(`para ${answer.who === 'A' ? 'B' : 'A'}`)
  }
  for (const body of sent) {
    const content = JSON.stringify(body.input)
    const other = owner(body) === 'A' ? 'B' : 'A'
    // Both words lists name "carne"/"brócoli" as likes or dislikes; the sentinels do not overlap.
    for (const word of only[other]) expect(content).not.toContain(word)
    expect(body.store).toBe(false)
    for (const field of ['previous_response_id', 'conversation', 'metadata', 'user', 'safety_identifier', 'prompt_cache_key']) {
      expect(body).not.toHaveProperty(field)
    }
  }
})

it('preferencias y comidas conocidas se recuperan solo en su propia instalación', async () => {
  for (const who of ['A', 'B'] as const) {
    use(who)
    const other = who === 'A' ? 'B' : 'A'
    const kitchen = await openKitchenPreview()
    const text = JSON.stringify(await kitchen.read())
    kitchen.close()
    const journal = await openJournalPreview()
    const { entries } = await journal.read()
    journal.close()
    expect(text).toContain(people[who].pantry)
    expect(text).not.toContain(people[other].pantry)
    expect(matchingMeals(entries, people[who].meal)).toHaveLength(1)
    expect(entries.some(row => row.kind === 'meal' && row.description === people[other].meal)).toBe(false)
  }
})
