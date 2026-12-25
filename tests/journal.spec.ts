import { expect, test } from '@playwright/test'

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, timezoneId: 'America/Bogota' })

test('hidratación: registro rápido, edición recuperada sin conexión, meta y borrado', async ({ page, context }) => {
  await page.goto('/')
  await page.evaluate(async () => { await navigator.serviceWorker.ready })
  await page.reload()
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  await context.setOffline(true)

  const card = page.getByRole('region', { name: 'Hidratación' })
  const meter = card.getByRole('progressbar', { name: 'Avance de la meta de hidratación' })
  await expect(card).toContainText('de 1.600 ml hoy')
  await expect(meter).toHaveAttribute('aria-valuenow', '0')
  for (const count of [1, 2]) {
    await card.getByRole('button', { name: '+250 ml' }).click()
    await expect(card.getByText(`Agua × ${count}`)).toBeVisible()
  }
  await card.getByLabel('Bebida para registro rápido').selectOption('coffee')
  await card.getByRole('button', { name: '+150 ml' }).click()
  await expect(card.getByText('Café × 1')).toBeVisible()
  await expect(card).toContainText('650 ml')
  await expect(card).toContainText('Agua simple: 500 ml')
  await expect(meter).toHaveAttribute('aria-valuenow', '40')

  // Repeated intakes stay folded until asked for.
  await expect(card.getByRole('button', { name: /^Editar bebida/ })).toHaveCount(0)
  await card.getByText('Agua × 2').click()
  await expect(card.getByRole('button', { name: /^Editar bebida/ })).toHaveCount(2)
  await card.getByRole('button', { name: /^Editar bebida/ }).first().click()
  await card.getByLabel('Volumen en ml').fill('330')
  await expect(card.getByText('Borrador guardado en este dispositivo.')).toBeVisible()
  await page.reload()
  await expect(card.getByLabel('Volumen en ml')).toHaveValue('330')
  await card.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(card).toContainText('730 ml')
  await expect(card.getByRole('alert')).toHaveCount(0)
  await card.getByRole('button', { name: '+150 ml' }).click()
  await expect(card.getByRole('alert')).toContainText('880 ml en la última hora')
  await card.getByText('Agua × 3').click()
  await card.getByRole('button', { name: /^Borrar bebida/ }).first().click()
  await page.getByRole('dialog').getByRole('button', { name: 'Sí, borrar' }).click()
  await expect(card.getByRole('alert')).toHaveCount(0)

  await expect(card.getByLabel('Día', { exact: true })).toHaveCount(0)
  await card.getByText('Buscar un día').click()
  await card.getByLabel('Día', { exact: true }).fill('2020-01-01')
  await expect(card.getByText('Sin bebidas registradas ese día.')).toBeVisible()

  await card.getByText('Meta diaria', { exact: true }).click()
  await expect(card.getByText('EFSA', { exact: false })).toBeVisible()
  await card.getByLabel('Meta diaria en ml', { exact: false }).fill('700')
  await card.getByRole('button', { name: 'Guardar meta' }).click()
  await expect(card).toContainText('Meta de 700 ml alcanzada')
  await expect(meter).toHaveAttribute('aria-valuenow', '100')
  await card.getByRole('button', { name: 'Usar la referencia' }).click()
  await expect(card).toContainText('de 1.600 ml hoy')

  await card.getByText('Café × 1').click()
  await card.locator('details', { hasText: 'Café × 1' }).getByRole('button', { name: /^Borrar bebida/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Sí, borrar' }).click()
  await expect(card.getByText('Café × 1')).toHaveCount(0)

  // iOS moves focus to the page container when the pressed button disappears: no frame around it.
  await page.evaluate(() => document.getElementById('contenido')!.focus({ focusVisible: true } as FocusOptions))
  await expect(page.locator('#contenido')).toHaveCSS('outline-style', 'none')
})

test('progreso: peso con tendencia y medidas, ocultables desde el perfil', async ({ page }) => {
  await page.goto('/progreso')
  const weight = page.getByRole('region', { name: 'Peso' })
  for (const [value, when] of [['82', '2026-01-01T08:00'], ['80.5', '2026-01-05T08:00']]) {
    await weight.getByRole('button', { name: 'Registrar peso' }).click()
    await weight.getByRole('spinbutton', { name: 'Peso en kg' }).fill(value)
    await weight.getByLabel('Fecha y hora').fill(when)
    await weight.getByRole('button', { name: 'Guardar', exact: true }).click()
    await expect(weight.getByRole('button', { name: 'Registrar peso' })).toBeVisible()
  }
  await expect(weight.locator('dl')).toContainText('-1,5 kg')
  await expect(weight.getByRole('img')).toHaveCount(2)
  await weight.getByRole('img').first().click()
  await expect(weight.locator('figcaption')).toContainText('82 kg')

  const measures = page.getByRole('region', { name: 'Medidas' })
  await measures.getByRole('button', { name: 'Registrar medida' }).click()
  await measures.getByLabel('Valor en cm').fill('90')
  await measures.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(measures.getByText('Cintura · 90 cm')).toBeVisible()

  await page.goto('/perfil')
  await page.getByRole('button', { name: 'Crear mi perfil' }).click()
  await page.getByRole('link', { name: 'Visibilidad de métricas' }).click()
  await page.getByLabel('Peso y medidas').click()
  await expect(page.getByText('Guardado en este dispositivo.')).toBeVisible()
  await page.goto('/progreso')
  await expect(page.getByText('Cifras de peso y medidas ocultas.', { exact: false })).toBeVisible()
  await expect(page.getByText('Peso registrado')).toHaveCount(2)
  await expect(page.getByText(/\d (kg|cm)/)).toHaveCount(0)
  await expect(page.getByRole('img')).toHaveCount(0)
})

test('bienestar: hambre y digestión con validación, borrador y reflow a 320px', async ({ page }) => {
  await page.goto('/bienestar')
  const mood = page.getByRole('region', { name: 'Hambre y ansiedad' })
  await mood.getByRole('button', { name: 'Registrar hambre o ansiedad' }).click()
  await mood.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Revisa los campos')
  await mood.getByLabel('Hambre física (1 a 5)').selectOption('4')
  await mood.getByLabel('Estrés').check()
  await expect(mood.getByText('Borrador guardado en este dispositivo.')).toBeVisible()
  await page.reload()
  await expect(mood.getByLabel('Estrés')).toBeChecked()
  await mood.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(mood.getByRole('listitem')).toContainText('Hambre 4/5')

  const digestion = page.getByRole('region', { name: 'Digestión' })
  await digestion.getByRole('button', { name: 'Registrar digestión' }).click()
  await digestion.getByLabel('Inflamación o distensión').check()
  await digestion.getByLabel('Intensidad (0 a 10)').selectOption('3')
  await page.setViewportSize({ width: 320, height: 640 })
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await digestion.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(digestion.getByRole('listitem')).toContainText('Intensidad 3/10')
})

test('comidas: registro sin conexión, borrador, búsqueda por día y borrado', async ({ page, context }) => {
  await page.goto('/comidas')
  await page.evaluate(async () => { await navigator.serviceWorker.ready })
  await page.reload()
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  await context.setOffline(true)

  const card = page.getByRole('region', { name: 'Comidas de hoy' })
  await card.getByRole('button', { name: 'Registrar comida' }).click()
  await card.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Revisa los campos')
  await card.getByLabel('Qué comiste').fill('Arepa con huevo')
  await card.getByLabel('Momento (opcional)').selectOption('breakfast')
  await expect(card.getByText('Borrador guardado en este dispositivo.')).toBeVisible()
  await page.reload()
  await expect(card.getByLabel('Qué comiste')).toHaveValue('Arepa con huevo')
  await card.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(card.getByRole('listitem')).toContainText('Desayuno')

  await card.getByRole('button', { name: /^Editar comida/ }).click()
  await card.getByLabel('Porción o cantidad (opcional)').fill('1 unidad')
  await card.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(card.getByRole('listitem')).toContainText('Porción: 1 unidad')

  const reaction = card.getByRole('region', { name: 'Cómo te cayó: Arepa con huevo' })
  await reaction.getByRole('button', { name: '¿Cómo te cayó?' }).click()
  await reaction.getByLabel('Diarrea').check()
  await reaction.getByLabel('Inflamación o distensión').check()
  await reaction.getByLabel('Intensidad (0 a 10)').selectOption('6')
  await expect(reaction.getByText('Borrador guardado en este dispositivo.')).toBeVisible()
  await page.reload()
  await reaction.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(reaction.getByRole('listitem')).toContainText('Intensidad 6/10')
  await page.getByRole('link', { name: 'Bienestar' }).click()
  await expect(page.getByRole('region', { name: 'Digestión' })).toContainText('Después de: Arepa con huevo')
  await page.getByRole('link', { name: 'Comidas', exact: true }).click()
  await reaction.getByRole('button', { name: /^Borrar digestión/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Sí, borrar' }).click()
  await expect(reaction.getByRole('listitem')).toHaveCount(0)

  await card.getByRole('button', { name: 'Registrar comida' }).click()
  await card.getByLabel('Qué comiste').fill('Sopa')
  await card.getByLabel('Fecha y hora').fill('2026-01-02T12:00')
  await card.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(card.getByRole('listitem')).toHaveCount(1)
  await card.getByText('Buscar un día').click()
  const picker = card.getByLabel('Día', { exact: true })
  await picker.fill('2026-01-02')
  await expect(card.getByRole('listitem').filter({ hasText: 'Sopa' })).toBeVisible()
  // Native iOS date controls overflow their container; they must not keep that appearance.
  await expect(picker).toHaveCSS('appearance', 'none')
  await expect(picker).toHaveCSS('min-width', '0px')

  await card.getByRole('button', { name: /^Borrar comida/ }).first().click()
  await page.getByRole('dialog').getByRole('button', { name: 'Sí, borrar' }).click()
  await expect(card.getByText('Sin comidas registradas hoy.', { exact: false })).toBeVisible()
  await page.setViewportSize({ width: 320, height: 640 })
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})

test('cámara: configura, estima sobre un borrador editable y muestra errores', async ({ page }) => {
  const sent: { authorization: string | null; body: { image: string; detail: string } }[] = []
  let failure = false
  await page.route('https://ai.example.test/analyze', async route => {
    const request = route.request()
    const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' }
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    sent.push({ authorization: await request.headerValue('authorization'), body: request.postDataJSON() })
    if (failure) return route.fulfill({ status: 429, headers, json: { error: 'budget' } })
    return route.fulfill({ headers, json: {
      items: [
        { name: 'Arepa', portion: '1 unidad', kcalMin: 150, kcalMax: 220 },
        { name: 'Huevo frito', portion: '1 unidad', kcalMin: 90, kcalMax: 130 },
      ],
      assumptions: 'Aceite no visible.', confidence: 'medium',
    } })
  })
  await page.goto('/comidas')
  const card = page.getByRole('region', { name: 'Comidas de hoy' })
  await card.getByRole('button', { name: 'Activar la cámara' }).click()
  await card.getByLabel('Dirección del servidor').fill('http://inseguro.test')
  await card.getByLabel('Código de acceso').fill('codigo-de-prueba-largo')
  await card.getByRole('button', { name: 'Guardar configuración' }).click()
  await expect(card.getByRole('alert')).toContainText('https')
  await card.getByLabel('Dirección del servidor').fill('https://ai.example.test/')
  await card.getByRole('button', { name: 'Guardar configuración' }).click()

  const image = await page.evaluate(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 2000
    canvas.height = 1000
    canvas.getContext('2d')!.fillRect(0, 0, 900, 900)
    return canvas.toDataURL('image/png').split(',')[1]
  })
  const choose = () => card.locator('input[type="file"]').setInputFiles({ name: 'plato.png', mimeType: 'image/png', buffer: Buffer.from(image, 'base64') })
  await choose()
  const analysis = card.getByRole('region', { name: 'Análisis de la foto' })
  await expect(analysis).toContainText('se envían a OpenAI')
  expect(sent).toHaveLength(0)
  await analysis.getByLabel('Detalles que no se ven (opcional)').fill('poco aceite')
  await analysis.getByRole('button', { name: 'Analizar' }).click()
  await expect(analysis).toContainText('150–220 kcal')
  expect(sent[0].authorization).toBe('Bearer codigo-de-prueba-largo')
  expect(sent[0].body.detail).toBe('poco aceite')
  expect(sent[0].body.image).toMatch(/^data:image\/jpeg;base64,/)
  await expect(card.getByRole('listitem').filter({ hasText: 'Porción:' })).toHaveCount(0)

  await analysis.getByRole('button', { name: 'Usar en el registro' }).click()
  await expect(card.getByLabel('Qué comiste')).toHaveValue('Arepa, Huevo frito')
  await expect(card.getByLabel('Calorías máximas estimadas (opcional)')).toHaveValue('350')
  await card.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(card.getByRole('list', { name: 'Registros: comida' })).toContainText('240–350 kcal aprox.')

  failure = true
  await choose()
  await analysis.getByRole('button', { name: 'Analizar' }).click()
  await expect(card.getByRole('alert')).toContainText('tope de gasto')
  await page.setViewportSize({ width: 320, height: 640 })
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})

test('copia de seguridad: descargar, borrar y restaurar desde Perfil', async ({ page }) => {
  await page.addInitScript(() => { navigator.canShare = () => false })
  await page.goto('/comidas')
  const meals = page.getByRole('region', { name: 'Comidas de hoy' })
  await meals.getByRole('button', { name: 'Registrar comida' }).click()
  await meals.getByLabel('Qué comiste').fill('Ajiaco')
  await meals.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(meals.getByRole('listitem')).toContainText('Ajiaco')

  await page.goto('/perfil')
  await page.getByRole('button', { name: 'Crear mi perfil' }).click()
  await page.getByLabel('Peso objetivo en kg (opcional)').fill('70')
  await page.getByRole('button', { name: 'Guardar objetivo' }).click()
  await expect(page.getByText('Objetivo guardado.')).toBeVisible()
  await page.goto('/progreso')
  await expect(page.getByText('Peso objetivo: 70 kg')).toBeVisible()
  await expect(page.getByText('datos ficticios')).toHaveCount(0)

  await page.goto('/perfil')
  const card = page.getByRole('region', { name: 'Copia de seguridad' })
  await card.getByText('Crear una copia').click()
  await card.getByLabel('Contraseña (opcional', { exact: false }).fill('frase de prueba')
  await card.getByRole('button', { name: 'Preparar copia' }).click()
  const download = page.waitForEvent('download')
  await card.getByRole('button', { name: 'Guardar archivo' }).click()
  const path = await (await download).path()

  await page.goto('/comidas')
  await meals.getByRole('button', { name: /^Borrar comida/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Sí, borrar' }).click()
  await expect(meals.getByRole('listitem')).toHaveCount(0)

  await page.goto('/perfil')
  await card.getByText('Restaurar una copia').click()
  await card.getByLabel('Archivo de copia').setInputFiles(path)
  await expect(card.getByRole('alert')).toContainText('tiene contraseña')
  await card.getByLabel('Contraseña de la copia').fill('frase de prueba')
  await card.getByRole('button', { name: 'Revisar copia' }).click()
  await expect(card.getByRole('region', { name: 'Revisión de la copia' })).toContainText('Nuevos: 1')
  await card.getByRole('button', { name: 'Restaurar', exact: true }).click()
  await expect(card.getByText('Restaurado: 1 nuevos')).toBeVisible()
  await page.setViewportSize({ width: 320, height: 640 })
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await page.goto('/comidas')
  await expect(meals.getByRole('listitem')).toContainText('Ajiaco')
})

test('patrones: explica qué envía, pide confirmación y conserva el resultado', async ({ page }) => {
  const sent: { days: unknown[] }[] = []
  await page.route('https://ai.example.test/patterns', async route => {
    const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' }
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    sent.push(route.request().postDataJSON())
    return route.fulfill({ headers, json: { patterns: [{ title: 'Cenas tardías', detail: 'En 3 de 3 días.' }], limits: 'Pocos días.' } })
  })
  await page.addInitScript(() => localStorage.setItem('ritmo-camera',
    JSON.stringify({ url: 'https://ai.example.test', code: 'codigo-de-prueba-largo' })))
  await page.goto('/comidas')
  const meals = page.getByRole('region', { name: 'Comidas de hoy' })
  // The browser's calendar, which near midnight differs from the one of the test process.
  const earlier = (days: number) => page.evaluate(ago => {
    const date = new Date()
    date.setDate(date.getDate() - ago)
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
  }, days)
  for (const day of [await earlier(2), await earlier(1), '']) {
    await meals.getByRole('button', { name: 'Registrar comida' }).click()
    await meals.getByLabel('Qué comiste').fill('Sopa')
    if (day) await meals.getByLabel('Fecha y hora').fill(`${day}T21:00`)
    await meals.getByRole('button', { name: 'Guardar', exact: true }).click()
    await expect(meals.getByRole('button', { name: 'Registrar comida' })).toBeEnabled()
  }
  await page.goto('/')
  const summary = page.getByRole('region', { name: 'Tu día' })
  await summary.getByRole('button', { name: 'Semana' }).click()
  const card = page.getByRole('region', { name: 'Patrones' })
  await card.getByRole('button', { name: 'Analizar mis patrones' }).click()
  await expect(card).toContainText('OpenAI')
  expect(sent).toHaveLength(0)
  await card.getByRole('button', { name: 'Enviar y analizar' }).click()
  await expect(card).toContainText('Cenas tardías')
  expect(sent[0].days).toHaveLength(3)
  await page.reload()
  await page.getByRole('region', { name: 'Tu día' }).getByRole('button', { name: 'Mes' }).click()
  await expect(card).toContainText('Cenas tardías')
})

test('comida escrita: calcula con IA una vez y después reutiliza lo guardado', async ({ page }) => {
  let calls = 0
  await page.route('https://ai.example.test/estimate', async route => {
    const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' }
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    calls++
    return route.fulfill({ headers, json: {
      items: [{ name: 'Masa de maíz', portion: '80 g', kcalMin: 120, kcalMax: 160 },
        { name: 'Queso', portion: '30 g', kcalMin: 80, kcalMax: 110 }],
      assumptions: 'Una arepa mediana.', confidence: 'medium',
    } })
  })
  await page.addInitScript(() => localStorage.setItem('ritmo-camera',
    JSON.stringify({ url: 'https://ai.example.test', code: 'codigo-de-prueba-largo' })))
  await page.goto('/comidas')
  const card = page.getByRole('region', { name: 'Comidas de hoy' })
  await card.getByRole('button', { name: 'Registrar comida' }).click()
  await card.getByLabel('Qué comiste').fill('Arepa con queso')
  await card.getByRole('button', { name: 'Calcular calorías' }).click()
  await expect(card.getByRole('list', { name: 'Ingredientes estimados' })).toContainText('Queso · 30 g')
  await expect(card.getByLabel('Calorías máximas estimadas (opcional)')).toHaveValue('270')
  await card.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(card.getByRole('list', { name: 'Registros: comida' })).toContainText('200–270 kcal aprox.')

  await card.getByRole('button', { name: 'Registrar comida' }).click()
  await card.getByLabel('Qué comiste').fill('arepa con QUESO')
  await card.getByRole('button', { name: 'Calcular calorías' }).click()
  await expect(card.getByText('sin nuevo análisis', { exact: false })).toBeVisible()
  await expect(card.getByLabel('Calorías mínimas estimadas (opcional)')).toHaveValue('200')
  // Typing another meal drops the figures of the previous one.
  await card.getByLabel('Qué comiste').fill('Sopa')
  await expect(card.getByLabel('Calorías mínimas estimadas (opcional)')).toHaveValue('')
  await card.getByRole('button', { name: 'Descartar' }).click()

  await card.getByText('Repetir una comida').click()
  await card.getByRole('button', { name: /^Arepa con queso/ }).click()
  await card.getByRole('button', { name: 'Guardar', exact: true }).click()
  await card.getByText('Repetir una comida').click()
  expect(calls).toBe(1)

  // How much of each thing, and whatever was missing.
  await card.getByRole('button', { name: /^Editar comida/ }).first().click()
  await card.getByRole('button', { name: 'Más Queso' }).click()
  await expect(card.getByRole('list', { name: 'Ingredientes estimados' })).toContainText('Queso · 2 × 30 g · 160–220 kcal')
  await expect(card.getByLabel('Calorías máximas estimadas (opcional)')).toHaveValue('380')
  await card.getByText('Añadir un ingrediente').click()
  await card.getByLabel('Ingrediente', { exact: true }).fill('Mantequilla')
  await card.getByLabel('Calorías, si las sabes').fill('45')
  await card.getByLabel('Calorías, si las sabes').press('Enter')
  await expect(card.getByLabel('Calorías máximas estimadas (opcional)')).toHaveValue('425')
  await card.getByLabel('Ingrediente', { exact: true }).fill('Guiso')
  await card.getByRole('button', { name: 'Añadir ingrediente' }).click()
  await expect(card.getByRole('button', { name: 'Más Masa de maíz' })).toHaveCount(2)
  expect(calls).toBe(2)
  await card.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(card.getByRole('list', { name: 'Registros: comida' }).first()).toContainText('kcal aprox.')
  await page.setViewportSize({ width: 320, height: 640 })
  await card.getByRole('button', { name: /^Editar comida/ }).first().click()
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})

test('cocina: gustos, plan, compras y despensa, y la próxima comida en Hoy', async ({ page }) => {
  await page.goto('/comidas')
  const tabs = page.getByRole('group', { name: 'Secciones de Comidas' })
  await tabs.getByRole('button', { name: 'Gustos' }).click()
  const tastes = page.getByRole('region', { name: 'Gustos y alergias' })
  await tastes.getByLabel('Alergias o intolerancias').fill('maní')
  await tastes.getByRole('button', { name: 'Guardar gustos' }).click()
  await expect(tastes.getByText('Gustos guardados.')).toBeVisible()

  await tabs.getByRole('button', { name: 'Plan' }).click()
  const plan = page.getByRole('region', { name: 'Plan de la semana' })
  await plan.getByLabel('Qué planeas comer').fill('Arroz con maní')
  await plan.getByRole('button', { name: 'Añadir al plan' }).click()
  await expect(plan.getByRole('list', { name: 'Plan: Hoy' })).toContainText('Contiene algo que marcaste: maní.')

  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Tu día' })).toContainText('Almuerzo: Arroz con maní')
  await page.getByRole('link', { name: 'Ver el plan' }).click()
  await tabs.getByRole('button', { name: 'Plan' }).click()
  await plan.getByRole('button', { name: 'Ya la comí' }).click()
  await expect(plan.getByRole('list', { name: 'Plan: Hoy' })).toContainText('registrada')
  await tabs.getByRole('button', { name: 'Diario' }).click()
  await expect(page.getByRole('list', { name: 'Registros: comida' })).toContainText('Arroz con maní')

  await tabs.getByRole('button', { name: 'Compras' }).click()
  const shopping = page.getByRole('region', { name: 'Lista de compras' })
  await shopping.getByLabel('Producto').fill('Huevos')
  await shopping.getByRole('button', { name: 'Añadir', exact: true }).click()
  await shopping.getByRole('checkbox').check()
  await shopping.getByRole('button', { name: /^Guardar lo comprado/ }).click()
  await expect(shopping.getByText('La lista está vacía.')).toBeVisible()
  await tabs.getByRole('button', { name: 'Despensa' }).click()
  const pantry = page.getByRole('region', { name: 'En casa' })
  await pantry.getByRole('button', { name: 'Se acabó Huevos' }).click()
  await tabs.getByRole('button', { name: 'Compras' }).click()
  await expect(shopping.getByRole('list', { name: 'Lista de compras' })).toContainText('Huevos')

  await page.setViewportSize({ width: 320, height: 640 })
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' })
  for (const name of ['Diario', 'Plan', 'Despensa', 'Gustos']) {
    await tabs.getByRole('button', { name }).click()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  }
})

test('recetas: confirma el envío, avisa alergias, guarda, pasa a compras y al plan', async ({ page }) => {
  const sent: Record<string, unknown>[] = []
  await page.route('https://ai.example.test/recipes', async route => {
    const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' }
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    sent.push(route.request().postDataJSON())
    return route.fulfill({ headers, json: { recipes: [{ title: 'Arroz con huevo', servings: 2, minutes: 20,
      ingredients: [{ name: 'Arroz', quantity: '1 taza', atHome: true }, { name: 'Salsa de maní', quantity: '1 cucharada', atHome: false }],
      steps: ['Cocina el arroz.', 'Añade el huevo.'], kcalMin: 300, kcalMax: 380 }], note: '' } })
  })
  await page.addInitScript(() => localStorage.setItem('ritmo-camera',
    JSON.stringify({ url: 'https://ai.example.test', code: 'codigo-de-prueba-largo' })))
  await page.goto('/comidas')
  const tabs = page.getByRole('group', { name: 'Secciones de Comidas' })
  await tabs.getByRole('button', { name: 'Gustos' }).click()
  const tastes = page.getByRole('region', { name: 'Gustos y alergias' })
  await tastes.getByLabel('Alergias o intolerancias').fill('maní')
  await tastes.getByRole('button', { name: 'Guardar gustos' }).click()
  await expect(tastes.getByText('Gustos guardados.')).toBeVisible()
  await tabs.getByRole('button', { name: 'Recetas' }).click()
  const card = page.getByRole('region', { name: 'Recetas' })
  await card.getByRole('button', { name: 'Proponer recetas' }).click()
  expect(sent).toHaveLength(0)
  await card.getByRole('button', { name: 'Enviar y proponer' }).click()
  const proposals = card.getByRole('list', { name: 'Propuestas' })
  await expect(proposals).toContainText('Cuidado: menciona algo que marcaste: maní.')
  expect(sent[0]).toMatchObject({ allergies: 'maní', extras: true, pantry: [] })
  await proposals.getByRole('button', { name: 'Lo que falta a la lista' }).click()
  await expect(card.getByText('Lo que falta quedó en la lista de compras.')).toBeVisible()
  await proposals.getByRole('button', { name: 'Guardar receta' }).click()
  const kept = card.getByRole('list', { name: 'Recetas guardadas' })
  await expect(kept).toContainText('Arroz con huevo')
  await kept.getByText('Añadir al plan').click()
  await kept.getByRole('button', { name: 'Poner en el plan' }).click()
  await expect(kept.getByText('Añadida al plan.')).toBeVisible()

  await page.reload()
  await tabs.getByRole('button', { name: 'Recetas' }).click()
  await expect(kept).toContainText('Arroz con huevo')
  expect(sent).toHaveLength(1)
  await tabs.getByRole('button', { name: 'Plan' }).click()
  await page.getByRole('button', { name: 'Ya la comí' }).click()
  await tabs.getByRole('button', { name: 'Diario' }).click()
  await expect(page.getByRole('list', { name: 'Registros: comida' })).toContainText('300–380 kcal')
  await page.setViewportSize({ width: 320, height: 640 })
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' })
  await tabs.getByRole('button', { name: 'Recetas' }).click()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})

test('recordatorios: activar, ver las horas, probar y desactivar', async ({ page }) => {
  const calls: { path: string; body: Record<string, unknown> }[] = []
  await page.route('https://ai.example.test/push/*', async route => {
    const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' }
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    calls.push({ path: new URL(route.request().url()).pathname, body: route.request().postDataJSON() })
    return route.fulfill({ headers, json: { ok: true, key: 'BA' } })
  })
  // The test browser has no push service, so the phone's side is simulated.
  await page.addInitScript(() => {
    localStorage.setItem('ritmo-camera', JSON.stringify({ url: 'https://ai.example.test', code: 'codigo-de-prueba-largo' }))
    let current: unknown = null
    Notification.requestPermission = async () => 'granted'
    PushManager.prototype.getSubscription = async () => current as PushSubscription | null
    PushManager.prototype.subscribe = async () => (current = {
      endpoint: 'https://web.push.apple.com/prueba', unsubscribe: async () => { current = null; return true },
    }) as PushSubscription
  })
  await page.goto('/perfil')
  const card = page.getByRole('region', { name: 'Recordatorios' })
  await card.getByLabel('Tomar agua').check()
  await expect(card).toContainText('7 avisos al día: 08:00, 10:00')
  await card.getByRole('button', { name: 'Activar avisos' }).click()
  await expect(card.getByText('Avisos guardados.')).toBeVisible()
  expect(calls.map(call => call.path)).toEqual(['/push/key', '/push/sync'])
  expect(calls[1].body).toMatchObject({ endpoint: 'https://web.push.apple.com/prueba', fastEnd: null })
  await card.getByRole('button', { name: 'Enviar prueba' }).click()
  await expect(card.getByText('Aviso de prueba enviado.')).toBeVisible()
  await card.getByRole('button', { name: 'Desactivar' }).click()
  await expect(card.getByText('Avisos desactivados.')).toBeVisible()
  expect(calls.at(-1)!.path).toBe('/push/off')
  await page.setViewportSize({ width: 320, height: 640 })
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})

test('aprendizaje: valorar, confirmar, ver lo que se envía y apagarlo', async ({ page }) => {
  const sent: { memory?: { likes: string[]; liked: unknown[] } }[] = []
  let count = 0
  await page.route('https://ai.example.test/recipes', async route => {
    const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' }
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    sent.push(route.request().postDataJSON())
    return route.fulfill({ headers, json: { recipes: [{ title: `Plato ${++count}`, servings: 1, minutes: 20,
      ingredients: [{ name: 'Brócoli', quantity: '1', atHome: true }], steps: ['Cocina.'], kcalMin: 100, kcalMax: 200 }], note: '' } })
  })
  await page.addInitScript(() => localStorage.setItem('ritmo-camera',
    JSON.stringify({ url: 'https://ai.example.test', code: 'codigo-de-prueba-largo' })))
  await page.goto('/comidas')
  const tabs = page.getByRole('group', { name: 'Secciones de Comidas' })
  await tabs.getByRole('button', { name: 'Recetas' }).click()
  const card = page.getByRole('region', { name: 'Recetas' })
  await card.getByRole('button', { name: 'Proponer recetas' }).click()
  for (const dish of [1, 2]) {
    await card.getByRole('button', { name: 'Enviar y proponer' }).click()
    const proposals = card.getByRole('list', { name: 'Propuestas' })
    await expect(proposals).toContainText(`Plato ${dish}`)
    await proposals.getByRole('button', { name: 'La preparé' }).click()
    await card.getByRole('group', { name: `Qué tal Plato ${dish}` }).getByRole('button', { name: 'Me gustó', exact: true }).click()
    await expect(card.getByRole('group', { name: `Qué tal Plato ${dish}` }).getByRole('button', { name: 'Me gustó', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await card.getByRole('button', { name: 'Proponer recetas' }).click()
  }
  expect(sent[0].memory).toBeUndefined()
  await tabs.getByRole('button', { name: 'Gustos' }).click()
  const question = page.getByRole('list', { name: 'Por confirmar' })
  await expect(question).toContainText('¿Te gusta Brócoli?')
  await question.getByRole('button', { name: 'Sí', exact: true }).click()
  await expect(question).toHaveCount(0)

  await page.reload()
  await tabs.getByRole('button', { name: 'Recetas' }).click()
  await card.getByRole('button', { name: 'Proponer recetas' }).click()
  await expect(card.getByRole('list', { name: 'Lo aprendido que se envía' })).toContainText('Te gusta: Brócoli')
  await card.getByRole('button', { name: 'Enviar y proponer' }).click()
  await expect.poll(() => sent.length).toBe(3)
  expect(sent[2].memory).toMatchObject({ likes: ['Brócoli'] })
  expect(sent[2].memory!.liked).toHaveLength(2)

  await tabs.getByRole('button', { name: 'Gustos' }).click()
  await page.getByLabel('Aprender de mis registros').click()
  await expect(page.getByText('Apagado: no se observa nada')).toBeVisible()
  await tabs.getByRole('button', { name: 'Recetas' }).click()
  await card.getByRole('button', { name: 'Proponer recetas' }).click()
  await card.getByRole('button', { name: 'Enviar y proponer' }).click()
  await expect.poll(() => sent.length).toBe(4)
  expect(sent[3].memory).toBeUndefined()
  await page.setViewportSize({ width: 320, height: 640 })
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' })
  for (const name of ['Recetas', 'Gustos']) {
    await tabs.getByRole('button', { name }).click()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  }
})

test('rutinas: avisan cuánto falta y aparecen con datos suficientes', async ({ page }) => {
  await page.goto('/progreso')
  const card = page.getByRole('region', { name: 'Tus rutinas' })
  await card.getByText(/^Esperando datos/).click()
  await expect(card.getByRole('list', { name: 'Esperando datos' })).toContainText('Faltan datos: llevas 0 de 7 días con comidas.')
  // Twelve invented days of meals, written where the diary keeps them.
  await page.evaluate(() => new Promise<void>((done, fail) => {
    const open = indexedDB.open('ritmo-preview-journal')
    open.onerror = () => fail(open.error)
    open.onsuccess = () => {
      const transaction = open.result.transaction('entries', 'readwrite')
      for (let ago = 1; ago <= 12; ago++) {
        const day = new Date()
        day.setDate(day.getDate() - ago)
        day.setHours(13, 0, 0, 0)
        const at = day.toISOString()
        transaction.objectStore('entries').put({ id: crypto.randomUUID(), revision: 1, createdAt: at, updatedAt: at, at, notes: null,
          kind: 'meal', type: 'lunch', description: 'Arroz', portion: null, kcalMin: null, kcalMax: null, items: [] })
      }
      transaction.oncomplete = () => { open.result.close(); done() }
    }
  }))
  await page.reload()
  await card.getByText('Horarios de comida').click()
  await expect(card.getByRole('list', { name: 'Horarios de comida' })).toContainText('Primera comida hacia las 13:00')
  await page.setViewportSize({ width: 320, height: 640 })
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})

test('digestión: dice cuánto falta, muestra coincidencias y deja decidir', async ({ page }) => {
  await page.goto('/bienestar')
  const card = page.getByRole('region', { name: 'Lo que se observa' })
  await expect(card).toContainText('llevas 0 de 10 comidas evaluadas')
  // Invented history: discomfort after the days with onion, none on the others.
  await page.evaluate(() => new Promise<void>((done, fail) => {
    const open = indexedDB.open('ritmo-preview-journal')
    open.onerror = () => fail(open.error)
    open.onsuccess = () => {
      const transaction = open.result.transaction('entries', 'readwrite')
      for (let ago = 1; ago <= 12; ago++) {
        const at = (hour: number) => { const day = new Date(); day.setDate(day.getDate() - ago); day.setHours(hour, 0, 0, 0); return day.toISOString() }
        const base = (instant: string) => ({ id: crypto.randomUUID(), revision: 1, createdAt: instant, updatedAt: instant, at: instant, notes: null })
        const name = ago <= 5 ? 'Cebolla' : 'Arroz'
        transaction.objectStore('entries').put({ ...base(at(13)), kind: 'meal', type: 'lunch', description: name, portion: null,
          kcalMin: null, kcalMax: null, items: [{ name, portion: '', kcalMin: 1, kcalMax: 2 }] })
        transaction.objectStore('entries').put({ ...base(at(15)), kind: 'digestion', symptoms: [ago <= 5 ? 'bloating' : 'none'],
          intensity: null, durationMinutes: null, bristol: null, mealId: null })
      }
      transaction.oncomplete = () => { open.result.close(); done() }
    }
  }))
  await page.reload()
  const found = card.getByRole('list', { name: 'Coincidencias' })
  await expect(found).toContainText('Molestias en 5 de 5 días evaluados en que lo comiste; sin él, en 0 de 7.')
  await found.getByRole('button', { name: 'Evitar en recetas' }).click()
  await expect(card).toContainText('Evitas en recetas: Cebolla.')
  await expect(found).toHaveCount(0)
  await page.reload()
  await expect(card).toContainText('Evitas en recetas: Cebolla.')
  await page.setViewportSize({ width: 320, height: 640 })
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})

test('menú: recomienda con las alergias, avisa en el teléfono y registra lo elegido', async ({ page }) => {
  let sent: Record<string, unknown> = {}
  await page.route('https://ritmo-menu.test/menu', async route => {
    sent = route.request().postDataJSON()
    await route.fulfill({ json: { dishes: [
      { name: 'Pollo con maní', price: '$30.000', verdict: 'good', why: 'Proteína.', changes: '', ask: '', kcalMin: 500, kcalMax: 700 },
      { name: 'Pescado a la plancha', price: '', verdict: 'adjust', why: 'Ligero.', changes: 'Salsa aparte.', ask: '¿Lleva mantequilla?', kcalMin: 350, kcalMax: 500 },
    ], drink: 'Agua con limón.', note: '' } })
  })
  await page.goto('/comidas')
  await page.evaluate(() => localStorage.setItem('ritmo-camera', JSON.stringify({ url: 'https://ritmo-menu.test', code: 'codigo-de-prueba-largo' })))
  await page.getByRole('group', { name: 'Secciones de Comidas' }).getByRole('button', { name: 'Gustos' }).click()
  const tastes = page.getByRole('region', { name: 'Gustos y alergias' })
  await tastes.getByLabel('Alergias o intolerancias').fill('maní')
  await tastes.getByRole('button', { name: 'Guardar gustos' }).click()
  await expect(tastes.getByText('Gustos guardados.')).toBeVisible()
  await page.reload()
  const card = page.getByRole('region', { name: 'En un restaurante' })
  await card.getByText('Elegir del menú').click()
  await card.getByLabel('Foto de la carta').setInputFiles({ name: 'carta.png', mimeType: 'image/png', buffer: await page.screenshot() })
  await card.getByRole('button', { name: 'Algo liviano' }).click()
  await card.getByRole('button', { name: 'Enviar y recomendar' }).click()
  const results = card.getByRole('region', { name: 'Recomendaciones de la carta' })
  // The declared allergy wins over the answer, and that dish goes last.
  await expect(results.getByRole('listitem').nth(1)).toContainText('Tiene inconvenientes')
  await expect(results.getByRole('listitem').nth(1)).toContainText('Cuidado: menciona maní.')
  expect(sent).toMatchObject({ allergies: 'maní', wishes: ['light'] })
  expect(Object.keys(sent).sort()).toEqual(['allergies', 'confirmedDislikes', 'confirmedLikes', 'diet', 'dislikes', 'excluded', 'images', 'likes', 'note', 'wishes'])
  await results.getByRole('button', { name: 'Elegí Pescado a la plancha' }).click()
  const meals = page.getByRole('region', { name: 'Comidas de hoy' })
  await expect(meals.getByLabel('Qué comiste')).toHaveValue('Pescado a la plancha')
  await meals.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(meals).toContainText('Pescado a la plancha')
  await page.reload()
  await card.getByText('Elegir del menú').click()
  await expect(results).toContainText('Pescado a la plancha')
})

test('lo que Ritmo sabe: controles por área y respuestas que se cambian y borran', async ({ page }) => {
  await page.goto('/comidas')
  await page.getByRole('group', { name: 'Secciones de Comidas' }).getByRole('button', { name: 'Gustos' }).click()
  await expect(page.getByRole('region', { name: 'Gustos y alergias' })).toContainText('Lo que Ritmo ha observado')
  // An invented earlier answer.
  await page.evaluate(() => new Promise<void>((done, fail) => {
    const open = indexedDB.open('ritmo-preview-kitchen')
    open.onerror = () => fail(open.error)
    open.onsuccess = () => {
      const transaction = open.result.transaction('records', 'readwrite')
      const at = new Date().toISOString()
      transaction.objectStore('records').put({ id: crypto.randomUUID(), revision: 1, createdAt: at, updatedAt: at, kind: 'verdict', subject: 'avoid', name: 'Cebolla', answer: 'confirmed' })
      transaction.oncomplete = () => { open.result.close(); done() }
    }
  }))
  await page.goto('/perfil')
  await page.getByRole('button', { name: 'Crear mi perfil' }).click()
  const card = page.getByRole('region', { name: 'Lo que Ritmo sabe de mí' })
  await card.getByText('Ver y controlar').click()
  await card.getByLabel('Rutinas').click()
  await expect(card.getByLabel('Rutinas')).not.toBeChecked()
  await expect(card.getByText('Observado en mis rutinas')).toHaveCount(0)
  await card.getByText('Mis respuestas').click()
  await card.getByRole('button', { name: 'Cambiar respuesta sobre Cebolla' }).click()
  await expect(card).toContainText('Coincidencia descartada: Cebolla')
  await card.getByRole('button', { name: 'Borrar todas mis respuestas' }).click()
  await card.getByRole('button', { name: 'Sí, borrar' }).click()
  await expect(card).toContainText('Todavía no has respondido nada.')
  await page.goto('/progreso')
  await expect(page.getByRole('region', { name: 'Tus rutinas' })).toContainText('apagado')
  await page.goto('/perfil')
  await card.getByText('Ver y controlar').click()
  await expect(card.getByLabel('Rutinas')).not.toBeChecked()
  await page.setViewportSize({ width: 320, height: 640 })
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})

test('informe para el médico: se prepara en el teléfono y se guarda como PDF', async ({ page }) => {
  await page.goto('/bienestar')
  await page.getByRole('button', { name: 'Registrar digestión' }).click()
  await page.getByLabel('Inflamación o distensión').check()
  await page.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Digestión', exact: true })).toContainText('Inflamación o distensión')
  const card = page.getByRole('region', { name: 'Informe para tu médico' })
  await card.getByText('Crear informe de digestión').click()
  await card.getByLabel('Motivo de consulta (opcional)').fill('Molestias después de almorzar')
  await card.getByRole('button', { name: 'Preparar informe' }).click()
  const preview = card.getByRole('region', { name: 'Vista previa del informe' })
  await expect(preview).toContainText('Molestias después de almorzar')
  await expect(preview).toContainText('Inflamación o distensión: 1 anotaciones')
  await page.evaluate(() => { Object.defineProperty(navigator, 'canShare', { value: () => false, configurable: true }) })
  const download = page.waitForEvent('download')
  await card.getByRole('button', { name: 'Guardar o compartir PDF' }).click()
  expect((await download).suggestedFilename()).toMatch(/^ritmo-digestion-\d{4}-\d{2}-\d{2}\.pdf$/)
  await page.setViewportSize({ width: 320, height: 640 })
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})

test('balance: dice lo que falta, calcula días marcados y dibuja los gráficos', async ({ page }) => {
  await page.goto('/perfil')
  await page.getByRole('button', { name: 'Crear mi perfil' }).click()
  await expect(page.getByRole('heading', { name: 'Personalización' })).toBeVisible()
  await page.goto('/progreso')
  const card = page.getByRole('region', { name: 'Balance de energía' })
  await expect(card).toContainText('un registro de peso, tu estatura, tu edad')
  await page.goto('/perfil/datos')
  await page.getByLabel(/Estatura/).fill('175')
  await page.getByLabel(/Edad/).fill('40')
  await page.getByRole('button', { name: /^Guardar/ }).click()
  await expect(page.getByText(/guardad/i).first()).toBeVisible()
  await page.goto('/progreso')
  // Invented records of the last five days.
  await page.evaluate(() => new Promise<void>((done, fail) => {
    const open = indexedDB.open('ritmo-preview-journal')
    open.onerror = () => fail(open.error)
    open.onsuccess = () => {
      const transaction = open.result.transaction('entries', 'readwrite')
      for (let ago = 5; ago >= 1; ago--) {
        const day = new Date(); day.setDate(day.getDate() - ago); day.setHours(12, 0, 0, 0)
        const at = day.toISOString()
        const base = () => ({ id: crypto.randomUUID(), revision: 1, createdAt: at, updatedAt: at, at, notes: null })
        const store = transaction.objectStore('entries')
        store.put({ ...base(), kind: 'meal', type: null, description: 'Comida de prueba', portion: null, kcalMin: 1600, kcalMax: 1800, items: [] })
        store.put({ ...base(), kind: 'day' })
        store.put({ ...base(), kind: 'weight', value: 92 - (5 - ago) * 0.4 })
      }
      transaction.oncomplete = () => { open.result.close(); done() }
    }
  }))
  await page.reload()
  await expect(card).toContainText('Promedio de 5 días completos')
  await expect(card.getByRole('group', { name: 'Balance de los últimos 14 días' }).getByRole('img')).toHaveCount(5)
  await expect(card).toContainText('5 de los últimos 28 días')
  const activity = page.getByRole('region', { name: 'Actividad' })
  await activity.getByRole('button', { name: 'Registrar actividad' }).click()
  await activity.getByLabel('Minutos').fill('45')
  await activity.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(activity).toContainText('Caminar · 45 min · Media')
  await page.setViewportSize({ width: 320, height: 640 })
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})

test('gráficos de ayuno, agua y cintura', async ({ page }) => {
  await page.goto('/')
  const water = page.getByRole('region', { name: 'Hidratación' })
  await water.getByRole('button', { name: '+250 ml' }).click()
  await water.getByText('Gráfico de la semana').click()
  await expect(water.getByRole('group', { name: 'Líquidos de los últimos 7 días' }).getByRole('img')).toHaveCount(1)
  await page.getByRole('combobox', { name: 'Duración orientativa' }).selectOption('840')
  await page.getByRole('button', { name: 'Iniciar ayuno' }).click()
  await page.getByRole('button', { name: 'Finalizar ayuno' }).click()
  const history = page.getByRole('region', { name: 'Historial de ayunos' })
  await history.getByRole('heading', { name: 'Historial de ayunos' }).click()
  await expect(history.getByRole('group', { name: 'Horas de ayuno de los últimos 14 días' }).getByRole('img')).toHaveCount(1)
  await page.goto('/progreso')
  const measures = page.getByRole('region', { name: 'Medidas' })
  await measures.getByRole('button', { name: 'Registrar medida' }).click()
  await measures.getByLabel('Valor en cm').fill('98')
  await measures.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(measures.getByRole('group', { name: 'Evolución de la cintura en cm' })).toBeVisible()
  await page.setViewportSize({ width: 320, height: 640 })
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})

test('Ritmo Life: suma lo que ya se registra, se personaliza, se apaga y se copia', async ({ page, context, browser }) => {
  const external: string[] = []
  context.on('request', request => { if (!request.url().startsWith('http://127.0.0.1') && !request.url().startsWith('data:') && !request.url().startsWith('blob:')) external.push(request.url()) })
  await page.goto('/')
  const card = page.getByRole('region', { name: 'Tu compañero' })
  await expect(card).toContainText('Nivel 1')
  await expect(card.getByRole('img', { name: 'Capibara saludando' })).toBeVisible()
  await page.goto('/comidas')
  await page.getByRole('button', { name: 'Registrar comida' }).click()
  await page.getByLabel('Qué comiste').fill('Arroz con pollo')
  await page.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(page.getByRole('region', { name: 'Comidas de hoy' })).toContainText('Arroz con pollo')
  await page.goto('/')
  await expect(card).toContainText('1 de 4 días esta semana')
  await card.getByRole('link', { name: 'Abrir Ritmo Life' }).click()
  const hero = page.getByRole('region', { name: 'Tu compañero' })
  await expect(hero).toContainText('10 XP en total')
  await expect(page.getByRole('list', { name: 'Conseguidos' })).toContainText('Primer plato')
  await expect(page.getByRole('img', { name: 'Tu jardín: etapa Semilla' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Tu jardín' })).toContainText('Crecimiento llega en el nivel 3')
  const custom = page.getByRole('region', { name: 'A tu gusto' })
  await custom.getByLabel('Personalidad').selectOption('direct')
  await expect(custom.getByLabel('Personalidad')).toHaveValue('direct')
  await page.getByRole('button', { name: 'Hoy descanso' }).click()
  await expect(page.getByRole('button', { name: 'Hoy descanso' })).toHaveAttribute('aria-pressed', 'true')
  await page.getByText('Reflexión de la semana').click()
  await page.getByLabel('¿Qué te funcionó esta semana?').fill('Cocinar con tiempo')
  await page.getByRole('button', { name: 'Guardar reflexión' }).click()
  await expect(hero).toContainText('35 XP en total')
  await page.reload()
  await expect(hero).toContainText('35 XP en total')
  await expect(custom.getByLabel('Personalidad')).toHaveValue('direct')

  await page.goto('/perfil')
  const copy = page.getByRole('region', { name: 'Copia de seguridad' })
  await copy.getByText('Crear una copia').click()
  await copy.getByRole('button', { name: 'Preparar copia' }).click()
  const download = page.waitForEvent('download')
  await copy.getByRole('button', { name: 'Guardar archivo' }).click()
  const path = await (await download).path()
  // Another installation, empty, receives the copy.
  const other = await browser.newContext()
  const phone = await other.newPage()
  await phone.goto(new URL('/perfil', page.url()).href)
  const received = phone.getByRole('region', { name: 'Copia de seguridad' })
  await received.getByText('Restaurar una copia').click()
  await received.getByLabel('Archivo de copia').setInputFiles(path)
  await received.getByRole('button', { name: 'Restaurar', exact: true }).click()
  await expect(received.getByText(/^Restaurado:/)).toBeVisible()
  await phone.goto(new URL('/perfil/vida', page.url()).href)
  await expect(phone.getByRole('region', { name: 'Tu compañero' })).toContainText('35 XP en total')
  await expect(phone.getByRole('region', { name: 'A tu gusto' }).getByLabel('Personalidad')).toHaveValue('direct')
  await other.close()

  await page.goto('/perfil/vida')
  await custom.getByRole('button', { name: 'Reiniciar Ritmo Life' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Sí, reiniciar' }).click()
  await expect(hero).toContainText('0 XP en total')
  await page.goto('/comidas')
  await expect(page.getByRole('region', { name: 'Comidas de hoy' })).toContainText('Arroz con pollo')

  await page.goto('/perfil/vida')
  await custom.getByLabel('Activar Ritmo Life').click()
  await expect(page.getByText('Está apagado')).toBeVisible()
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Hidratación' })).toBeVisible()
  await expect(card).toHaveCount(0)
  await page.goto('/perfil/vida')
  await page.getByLabel('Activar Ritmo Life').click()
  await page.setViewportSize({ width: 320, height: 640 })
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  expect(external).toEqual([])
})

test('despensa: varios a la vez, por texto o foto, siempre con revisión', async ({ page }) => {
  let sent: Record<string, unknown> = {}
  await page.route('https://ritmo-pantry.test/pantry', async route => {
    const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' }
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    sent = route.request().postDataJSON()
    return route.fulfill({ headers, json: { items: [{ name: 'Yogur', quantity: '1', place: 'fridge' }, { name: 'Leche', quantity: '', place: 'fridge' }], note: '' } })
  })
  await page.goto('/comidas')
  await page.evaluate(() => localStorage.setItem('ritmo-camera', JSON.stringify({ url: 'https://ritmo-pantry.test', code: 'codigo-de-prueba-largo' })))
  await page.reload()
  await page.getByRole('group', { name: 'Secciones de Comidas' }).getByRole('button', { name: 'Despensa' }).click()
  await page.getByText('Añadir varios a la vez').click()
  await page.getByLabel('Dicta o escribe').fill('dos huevos, leche')
  await page.getByRole('button', { name: 'Revisar la lista' }).click()
  await page.getByRole('button', { name: 'Guardar 2 en la despensa' }).click()
  await expect(page.getByRole('list', { name: 'Despensa', exact: true })).toContainText('Huevos · dos')
  await page.getByLabel('Foto de la nevera o la despensa').setInputFiles({ name: 'nevera.png', mimeType: 'image/png', buffer: await page.screenshot() })
  expect(sent).toEqual({})
  await page.getByRole('button', { name: 'Enviar foto' }).click()
  const review = page.getByRole('list', { name: 'Productos por revisar' })
  // What is already at home starts unticked.
  await expect(review.getByRole('checkbox', { name: /Leche/ })).not.toBeChecked()
  await page.getByRole('button', { name: 'Guardar 1 en la despensa' }).click()
  await expect(page.getByRole('list', { name: 'Nevera' })).toContainText('Yogur')
  expect(Object.keys(sent)).toEqual(['image'])
  await page.setViewportSize({ width: 320, height: 640 })
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
})
