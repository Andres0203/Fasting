import { expect, test, type Page } from '@playwright/test'

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

async function sample(page: Page) {
  await page.goto('/perfil')
  await page.getByRole('button', { name: 'Abrir perfil de ejemplo' }).click()
  // The empty state shares the heading, so wait for a link that needs the stored profile.
  await expect(page.getByRole('link', { name: 'Datos personales' })).toBeVisible()
}

test('recupera un borrador personal al reabrir y protege la navegación', async ({ page, context }) => {
  await sample(page)
  await page.getByRole('link', { name: 'Datos personales' }).click()
  await page.getByLabel('Apodo').fill('Muestra Brisa')
  await expect.poll(() => page.evaluate(async () => {
    return new Promise<number>((resolve, reject) => {
      const request = indexedDB.open('ritmo-preview-profile-health', 20)
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        const db = request.result
        const count = db.transaction('drafts').objectStore('drafts').count()
        count.onerror = () => { db.close(); reject(count.error) }
        count.onsuccess = () => { db.close(); resolve(count.result) }
      }
    })
  })).toBe(1)
  const returned = await context.newPage()
  await page.close()
  await returned.goto('/perfil/datos')
  await expect(returned.getByText('Borrador recuperado.')).toBeVisible()
  await expect(returned.getByLabel('Apodo')).toHaveValue('Muestra Brisa')
  await returned.getByRole('link', { name: 'Perfil', exact: true }).click()
  const dialog = returned.getByRole('dialog', { name: 'Cambios pendientes' })
  await dialog.getByRole('button', { name: 'Seguir editando' }).click()
  await expect(returned.getByLabel('Apodo')).toHaveValue('Muestra Brisa')
  await returned.getByRole('link', { name: 'Perfil', exact: true }).click()
  await dialog.getByRole('button', { name: 'Guardar y continuar' }).click()
  await expect(returned.getByRole('heading', { name: 'Muestra Brisa' })).toBeVisible()

  await returned.getByRole('link', { name: 'Datos personales' }).click()
  await returned.getByLabel('Apodo').fill('Descartar muestra')
  await returned.getByRole('link', { name: 'Cancelar', exact: true }).click()
  await dialog.getByRole('button', { name: 'Descartar y continuar' }).click()
  await expect(returned.getByRole('heading', { name: 'Muestra Brisa' })).toBeVisible()
  await returned.getByRole('link', { name: 'Datos personales' }).click()
  await expect(returned.getByLabel('Apodo')).toHaveValue('Muestra Brisa')
  await expect(returned.getByText('Borrador recuperado.')).toHaveCount(0)
})

test('configura ayuno habitual y flexible y guarda la configuración sin conexión', async ({ page, context, baseURL }) => {
  const external: string[] = []
  page.on('request', request => { if (new URL(request.url()).origin !== baseURL) external.push(request.url()) })
  await sample(page)
  await page.evaluate(async () => { await navigator.serviceWorker.ready })
  await page.reload()
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  await context.setOffline(true)
  await page.getByRole('link', { name: 'Ayuno y horarios' }).click()
  await page.getByLabel('Modalidad').selectOption('habitual')
  await page.getByLabel('Duración del ayuno').selectOption('840')
  await page.getByLabel('Hora de inicio habitual').fill('20:00')
  await expect(page.getByText(/10:00 del día siguiente/)).toBeVisible()
  await page.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(page.getByText('Guardado en este dispositivo.')).toBeVisible()
  await page.reload()
  await expect(page.getByLabel('Hora de inicio habitual')).toHaveValue('20:00')
  await page.getByLabel('Modalidad').selectOption('flexible')
  await expect(page.getByLabel('Hora de inicio habitual')).toHaveCount(0)
  await page.getByRole('button', { name: 'Guardar', exact: true }).click()
  await expect(page.getByText('Guardado en este dispositivo.')).toBeVisible()
  await page.reload()
  await expect(page.getByLabel('Modalidad')).toHaveValue('flexible')
  const names = await page.evaluate(async () => (await indexedDB.databases()).map(db => db.name).sort())
  expect(names).toEqual(['ritmo-preview-profile-core', 'ritmo-preview-profile-health'])
  expect(external).toEqual([])
})

test('conserva apariencia y visibilidad granular al recargar en una pantalla estrecha', async ({ page }) => {
  await sample(page)
  await page.getByRole('link', { name: 'Apariencia y accesibilidad' }).click()
  await page.getByRole('combobox', { name: 'Tema', exact: true }).selectOption('dark')
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
  await page.getByRole('combobox', { name: 'Transparencia', exact: true }).selectOption('reduced')
  await expect(page.locator('.shell')).toHaveAttribute('data-solid', 'true')
  await page.reload()
  await expect(page.getByRole('combobox', { name: 'Tema', exact: true })).toHaveValue('dark')
  await expect(page.getByRole('combobox', { name: 'Transparencia', exact: true })).toHaveValue('reduced')
  await page.getByRole('link', { name: 'Volver a Perfil' }).click()
  await page.getByRole('link', { name: 'Visibilidad de métricas' }).click()
  await expect(page.getByLabel('Rachas', { exact: true })).not.toBeChecked()
  await page.getByLabel('Hidratación', { exact: true }).click()
  await expect(page.getByText('Guardado en este dispositivo.')).toBeVisible()
  await expect(page.getByLabel('Hidratación', { exact: true })).not.toBeChecked()
  await page.getByLabel('Ocultar todas las métricas').click()
  await expect(page.getByLabel('Ocultar todas las métricas')).toBeChecked()
  await page.reload()
  await expect(page.getByLabel('Ocultar todas las métricas')).toBeChecked()
  await page.getByLabel('Ocultar todas las métricas').click()
  await expect(page.getByLabel('Ocultar todas las métricas')).not.toBeChecked()
  await expect(page.getByLabel('Hidratación', { exact: true })).not.toBeChecked()

  await page.setViewportSize({ width: 320, height: 480 })
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%' })
  await page.getByRole('link', { name: 'Volver a Perfil' }).click()
  await page.getByRole('link', { name: 'Datos personales' }).click()
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%' })
  const form = page.locator('form')
  await expect(form.getByLabel('Apodo')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320)
  await form.getByRole('button', { name: 'Guardar', exact: true }).scrollIntoViewIfNeeded()
  await expect(form.getByRole('button', { name: 'Guardar', exact: true })).toBeInViewport()
})
