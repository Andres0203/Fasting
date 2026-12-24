import { expect, test } from '@playwright/test'

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, timezoneId: 'America/Bogota' })

const start = new Date('2030-01-10T20:00:00-05:00')

/** The history is folded until asked for. */
async function openHistory(page: import('@playwright/test').Page) {
  const fold = page.locator('details', { has: page.getByRole('heading', { name: 'Historial de ayunos' }) })
  if (!await fold.evaluate(element => (element as HTMLDetailsElement).open)) await fold.locator('summary').click()
}

test('temporizador: inicia, sobrevive al cierre sin conexión, corrige, finaliza y guarda historial', async ({ page, context, baseURL }) => {
  const external: string[] = []
  context.on('request', request => { if (new URL(request.url()).origin !== baseURL) external.push(request.url()) })
  await context.clock.install({ time: start })
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Iniciar ayuno' })).toBeDisabled()
  await expect(page.getByRole('timer')).toHaveText('00:00:00')
  await expect(page.getByRole('button', { name: 'Iniciar ayuno' })).toBeInViewport({ ratio: 1 })
  await page.getByRole('combobox', { name: 'Duración orientativa' }).selectOption('840')
  await page.getByRole('button', { name: 'Iniciar ayuno' }).click()
  await expect(page.getByRole('heading', { name: 'Ayuno en curso', exact: true })).toBeVisible()
  await page.evaluate(async () => { await navigator.serviceWorker.ready })
  await page.reload()
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)

  // Closed app and no network: elapsed time comes from the stored instant.
  await context.setOffline(true)
  await page.close()
  await context.clock.setSystemTime(new Date(start.getTime() + 3 * 3_600_000))
  const returned = await context.newPage()
  await returned.goto('/')
  await expect(returned.getByRole('timer')).toHaveText(/^03:00:\d\d$/)
  await expect(returned.getByText(/^1[01]:\d\d:\d\d$/).last()).toBeVisible()
  await expect(returned.getByRole('progressbar', { name: 'Progreso hacia la duración orientativa' })).toHaveAttribute('aria-valuenow', '21')

  await returned.getByRole('button', { name: 'Corregir inicio' }).click()
  await returned.getByLabel('Inicio del ayuno').fill('2030-01-11T09:00')
  await returned.getByRole('button', { name: 'Guardar inicio' }).click()
  await expect(returned.getByRole('alert')).toHaveText('El inicio no puede estar en el futuro.')
  await returned.getByLabel('Inicio del ayuno').fill('2030-01-10T18:00')
  await returned.getByRole('link', { name: 'Comidas', exact: true }).click()
  const pending = returned.getByRole('dialog', { name: 'Cambios pendientes' })
  await pending.getByRole('button', { name: 'Seguir editando' }).click()
  await returned.getByRole('button', { name: 'Guardar inicio' }).click()
  await expect(returned.getByText('Hora de inicio corregida.')).toBeVisible()
  await expect(returned.getByRole('timer')).toHaveText(/^05:00:\d\d$/)

  await returned.getByRole('button', { name: 'Finalizar ayuno' }).click()
  await expect(returned.getByText('Ayuno guardado en el historial.')).toBeVisible()
  const history = returned.getByRole('list', { name: 'Historial de ayunos' })
  await openHistory(returned)
  await expect(history.getByRole('listitem')).toHaveCount(1)
  await expect(history).toContainText('5 h 00 min')
  await expect(history).toContainText('Orientativo: 14 h')
  await returned.reload()
  await openHistory(returned)
  await expect(history.getByRole('listitem')).toHaveCount(1)

  // An unsaved edit of a record survives closing the app, still offline.
  await openHistory(returned)
  await history.getByRole('button', { name: /^Editar ayuno/ }).click()
  await returned.getByLabel('Inicio del ayuno').fill('2030-01-10T17:00')
  await expect(returned.getByText('Borrador guardado en este dispositivo.', { exact: false })).toBeVisible()
  await returned.reload()
  await expect(returned.getByLabel('Inicio del ayuno')).toHaveValue('2030-01-10T17:00')
  await returned.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(history).toContainText('6 h 00 min')
  await expect(history.getByText('Cambios guardados.')).toBeVisible()

  // Saving without changes just closes the form.
  await history.getByRole('button', { name: /^Editar ayuno/ }).click()
  await returned.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(returned.getByLabel('Inicio del ayuno')).toHaveCount(0)

  // A date field changed without any event is still saved.
  await history.getByRole('button', { name: /^Editar ayuno/ }).click()
  // Let the screen settle: a redraw after opening would put the stored value back.
  await returned.waitForTimeout(500)
  await returned.getByLabel('Inicio del ayuno').evaluate((input: HTMLInputElement) => { input.value = '2030-01-10T16:00' })
  await returned.getByRole('button', { name: 'Guardar cambios' }).click()
  await expect(history).toContainText('7 h 00 min')

  await history.getByRole('button', { name: /^Borrar ayuno/ }).click()
  await returned.getByRole('dialog', { name: '¿Borrar este registro?' }).getByRole('button', { name: 'Sí, borrar' }).click()
  await openHistory(returned)
  await expect(returned.getByText('Aquí aparecerán los ayunos que finalices.')).toBeVisible()
  expect(external).toEqual([])
})

test('deshace una finalización y cierra con otra hora un ayuno olvidado', async ({ page, context }) => {
  await context.clock.install({ time: start })
  await page.goto('/')
  await page.getByRole('combobox', { name: 'Duración orientativa' }).selectOption('840')
  await page.getByRole('button', { name: 'Iniciar ayuno' }).click()
  await page.getByRole('button', { name: 'Finalizar ayuno' }).click()
  await page.getByRole('button', { name: 'Deshacer finalización' }).click()
  await expect(page.getByRole('heading', { name: 'Ayuno en curso', exact: true })).toBeVisible()
  await openHistory(page)
  await expect(page.getByText('Aquí aparecerán los ayunos que finalices.')).toBeVisible()

  await context.clock.setSystemTime(new Date(start.getTime() + 30 * 3_600_000))
  await page.getByRole('button', { name: 'Finalizar con otra hora' }).click()
  await page.getByLabel('Final del ayuno').fill('2030-01-11T10:00')
  await page.getByRole('button', { name: 'Finalizar a esa hora' }).click()
  await openHistory(page)
  await expect(page.getByRole('list', { name: 'Historial de ayunos' })).toContainText('13 h')
})

test('reutiliza el perfil, permite cancelar y respeta el ayuno desactivado', async ({ page }) => {
  await page.goto('/perfil')
  await page.getByRole('button', { name: 'Crear mi perfil' }).click()
  await page.getByRole('link', { name: 'Ayuno y horarios' }).click()
  await page.getByLabel('Modalidad').selectOption('habitual')
  await page.getByLabel('Duración del ayuno').selectOption('720')
  await page.getByLabel('Hora de inicio habitual').fill('20:00')
  await page.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(page.getByText('Guardado en este dispositivo.')).toBeVisible()

  await page.goto('/')
  await expect(page.getByRole('combobox', { name: 'Duración orientativa' })).toHaveValue('720')
  await expect(page.getByText(/de 20:00 a 08:00 del día siguiente/)).toBeVisible()
  await page.getByRole('button', { name: 'Iniciar ayuno' }).click()
  await page.getByRole('combobox', { name: 'Duración orientativa' }).selectOption('960')
  await expect(page.getByText('Duración actualizada.')).toBeVisible()
  await page.getByRole('button', { name: 'Cancelar ayuno' }).click()
  const dialog = page.getByRole('dialog', { name: '¿Cancelar este ayuno?' })
  await dialog.getByRole('button', { name: 'Seguir con el ayuno' }).click()
  await expect(page.getByRole('heading', { name: 'Ayuno en curso', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Cancelar ayuno' }).click()
  await dialog.getByRole('button', { name: 'Sí, cancelar ayuno' }).click()
  await openHistory(page)
  await expect(page.getByText('Aquí aparecerán los ayunos que finalices.')).toBeVisible()

  await page.getByRole('link', { name: 'Ayuno y horarios' }).click()
  await page.getByLabel('Modalidad').selectOption('disabled')
  await page.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(page.getByText('Guardado en este dispositivo.')).toBeVisible()
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Ayuno desactivado' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Iniciar ayuno' })).toHaveCount(0)
  await expect(page.getByRole('timer')).toHaveText('00:00:00')
})

test('reflow a 320px con texto al 200% y cronómetro de ancho estable', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto('/')
  await page.getByRole('combobox', { name: 'Duración orientativa' }).selectOption('840')
  await page.getByRole('button', { name: 'Iniciar ayuno' }).click()
  const clock = page.getByRole('timer')
  await expect(clock).toBeVisible()
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  const widths = await clock.evaluate(element => ['11:11:11', '00:00:00'].map(text => {
    const probe = element.cloneNode() as HTMLElement
    probe.textContent = text
    probe.style.display = 'inline-block'
    element.parentElement!.append(probe)
    const width = probe.getBoundingClientRect().width
    probe.remove()
    return width
  }))
  expect(Math.abs(widths[0] - widths[1])).toBeLessThan(1)
  const ring = (await page.getByRole('progressbar', { name: 'Progreso hacia la duración orientativa' }).boundingBox())!
  const digits = (await clock.boundingBox())!
  expect(digits.x).toBeGreaterThanOrEqual(ring.x)
  expect(digits.x + digits.width).toBeLessThanOrEqual(ring.x + ring.width)
  for (const name of ['Finalizar ayuno', 'Corregir inicio', 'Cancelar ayuno']) {
    const box = (await page.getByRole('button', { name }).boundingBox())!
    expect(box.height).toBeGreaterThanOrEqual(44)
  }
})

test('resume el día en Hoy y se actualiza al registrar', async ({ page }) => {
  await page.goto('/')
  const summary = page.getByRole('region', { name: 'Tu día' })
  await expect(summary).toContainText('Sin ayuno hoy')
  await expect(summary).toContainText('0 ml')
  await page.getByRole('button', { name: '+250 ml' }).click()
  await expect(summary).toContainText('250 ml')
  await page.getByRole('combobox', { name: 'Duración orientativa' }).selectOption('720')
  await page.getByRole('button', { name: 'Iniciar ayuno' }).click()
  await expect(summary).toContainText('En curso · 0 h 00 min')
  await page.setViewportSize({ width: 320, height: 640 })
  await page.goto('/')
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%' })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
})

test('cuenta la ventana de alimentación, resume la semana y permite editar desde el resumen', async ({ page, context }) => {
  await context.clock.install({ time: start })
  await page.goto('/')
  await page.getByRole('combobox', { name: 'Duración orientativa' }).selectOption('840')
  await page.getByRole('button', { name: 'Iniciar ayuno' }).click()
  await expect(page.getByRole('heading', { name: 'Ayuno en curso', exact: true })).toBeVisible()
  await context.clock.setSystemTime(new Date(start.getTime() + 3_600_000))
  await page.getByRole('button', { name: 'Finalizar ayuno' }).click()
  await context.clock.setSystemTime(new Date(start.getTime() + 3 * 3_600_000))
  await expect(page.getByRole('timer', { name: 'Tiempo desde el último ayuno' })).toHaveText(/^02:00:\d\d$/)
  await expect(page.getByText('ventana de alimentación', { exact: true })).toBeVisible()

  await expect(page.getByRole('button', { name: /^Editar ayuno del/ })).toBeHidden()
  const summary = page.getByRole('region', { name: 'Tu día' })
  await summary.getByRole('button', { name: 'Editar ayuno de hoy' }).click()
  await expect(page.getByRole('button', { name: /^Editar ayuno del/ })).toBeVisible()

  await summary.getByRole('button', { name: 'Semana' }).click()
  const week = page.getByRole('region', { name: 'Tu semana' })
  await expect(week).toContainText('1 · promedio 1 h 00 min')
  await week.getByText('Día por día').click()
  // The list stays open while the clock keeps running.
  await context.clock.runFor(3_000)
  await expect(week.getByRole('list', { name: 'Día por día' })).toContainText('Ayuno 1 h 00 min')

  await week.getByRole('button', { name: 'Día', exact: true }).click()
  await summary.getByRole('link', { name: 'Editar sueño' }).click()
  const sleep = page.getByRole('region', { name: 'Sueño' })
  await sleep.getByRole('button', { name: 'Registrar sueño' }).click()
  await sleep.getByLabel('Hora de acostarte').fill('2030-01-09T23:00')
  await sleep.getByLabel('Hora de despertar').fill('2030-01-10T06:30')
  await sleep.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(sleep.getByRole('listitem')).toContainText('7 h 30 min')
  await page.goto('/')
  await expect(page.getByRole('region', { name: 'Tu día' })).toContainText('7 h 30 min')
})
