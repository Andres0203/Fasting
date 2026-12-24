import { expect, test, type Page, type Route } from '@playwright/test'

// Two installations (separate browser contexts) against one AI server. Every person is synthetic.
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' }
const recipe = (title: string) => ({ recipes: [{ title, servings: 1, minutes: 10,
  ingredients: [{ name: title, quantity: '1', atHome: true }], steps: ['Listo.'], kcalMin: 100, kcalMax: 200 }], note: '' })
type Sent = { allergies: string; likes: string; dislikes: string; diet: string | null; pantry: string[] }

const people = {
  a: { diet: 'omnivore', likes: 'carne, arroz', dislikes: 'brócoli', allergies: 'lactosa', pantry: 'Carne molida' },
  b: { diet: 'vegetarian', likes: 'brócoli, lentejas', dislikes: 'carne', allergies: '', pantry: 'Lentejas' },
}

async function install(page: Page, person: typeof people.a, answer: (route: Route, sent: Sent) => Promise<void>) {
  await page.route('https://ai.example.test/recipes', async route => {
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors })
    await answer(route, route.request().postDataJSON() as Sent)
  })
  // Same server address and access code on both.
  await page.addInitScript(() => localStorage.setItem('ritmo-camera',
    JSON.stringify({ url: 'https://ai.example.test', code: 'codigo-compartido-de-prueba' })))
  await page.goto('/comidas')
  await tab(page, 'Gustos')
  const tastes = page.getByRole('region', { name: 'Gustos y alergias' })
  await tastes.getByLabel('Tipo de alimentación').selectOption(person.diet)
  await tastes.getByLabel('Lo que me gusta').fill(person.likes)
  await tastes.getByLabel('Lo que no me gusta mucho').fill(person.dislikes)
  await tastes.getByLabel('Alergias o intolerancias').fill(person.allergies)
  await tastes.getByRole('button', { name: 'Guardar gustos' }).click()
  await expect(tastes.getByText('Gustos guardados.')).toBeVisible()
  await tab(page, 'Despensa')
  const pantry = page.getByRole('region', { name: 'En casa' })
  await pantry.getByLabel(/^Producto/).fill(person.pantry)
  await pantry.getByRole('button', { name: /^(Añadir|Guardar)/ }).click()
  await expect(pantry.getByText(person.pantry)).toBeVisible()
}

const tab = (page: Page, name: string) =>
  page.getByRole('group', { name: 'Secciones de Comidas' }).getByRole('button', { name }).click()

async function ask(page: Page) {
  await tab(page, 'Recetas')
  const card = page.getByRole('region', { name: 'Recetas' })
  await card.getByRole('button', { name: 'Proponer recetas' }).click()
  await card.getByRole('button', { name: 'Enviar y proponer' }).click()
  return card
}

test('dos instalaciones: cada solicitud lleva solo lo suyo, en paralelo y con errores', async ({ browser }) => {
  const sent: Record<'a' | 'b', Sent[]> = { a: [], b: [] }
  const pages = {} as Record<'a' | 'b', Page>
  for (const who of ['a', 'b'] as const) {
    pages[who] = await (await browser.newContext()).newPage()
    await install(pages[who], people[who], async (route, body) => {
      sent[who].push(body)
      // A's first request fails; B answers while A is still waiting.
      if (who === 'a' && sent.a.length === 1) return route.fulfill({ status: 502, headers: cors, json: { error: 'provider' } })
      if (who === 'a') await new Promise(done => setTimeout(done, 700))
      await route.fulfill({ headers: cors, json: recipe(`Receta de ${who.toUpperCase()} ${sent[who].length}`) })
    })
  }
  const first = await ask(pages.a)
  await expect(first.getByRole('alert')).toContainText('no respondió')
  // A retries from the same confirmation while B asks for the first time.
  const a = first
  const [, b] = await Promise.all([a.getByRole('button', { name: 'Enviar y proponer' }).click(), ask(pages.b)])
  await expect(a.getByRole('list', { name: 'Propuestas' })).toContainText('Receta de A 2')
  await expect(b.getByRole('list', { name: 'Propuestas' })).toContainText('Receta de B 1')
  await expect(a).not.toContainText('Receta de B')
  await expect(b).not.toContainText('Receta de A')
  for (const who of ['a', 'b'] as const) {
    for (const body of sent[who]) {
      expect(body).toMatchObject({ diet: people[who].diet, likes: people[who].likes, allergies: people[who].allergies, pantry: [people[who].pantry] })
    }
  }
  expect(JSON.stringify(sent.b)).not.toMatch(/lactosa|arroz|Carne molida/)
})

test('una respuesta atrasada no pisa a la más reciente y los cambios de gustos se avisan', async ({ page }) => {
  let calls = 0
  let release = () => {}
  const held = new Promise<void>(done => { release = done })
  await install(page, people.a, async route => {
    const call = ++calls
    if (call === 1) await held
    await route.fulfill({ headers: cors, json: recipe(call === 1 ? 'Receta vieja' : 'Receta nueva') })
  })
  await ask(page)
  await tab(page, 'Plan')
  const card = await ask(page)
  await expect(card).toContainText('Receta nueva')
  const late = page.waitForResponse(response => response.url().endsWith('/recipes') && response.request().method() === 'POST')
  release()
  await late
  await tab(page, 'Plan')
  await tab(page, 'Recetas')
  await expect(card).toContainText('Receta nueva')
  await expect(card).not.toContainText('Receta vieja')

  await tab(page, 'Gustos')
  const tastes = page.getByRole('region', { name: 'Gustos y alergias' })
  await tastes.getByLabel('Alergias o intolerancias').fill('lactosa, maní')
  await tastes.getByRole('button', { name: 'Guardar gustos' }).click()
  await expect(tastes.getByText('Gustos guardados.')).toBeVisible()
  await tab(page, 'Recetas')
  await expect(card).toContainText('antes de cambiar tus alergias')
})
