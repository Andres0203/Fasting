import { expect, test } from '@playwright/test'
import { createServer } from 'node:http'
import { once } from 'node:events'
import type { AddressInfo } from 'node:net'

for (const width of [320, 375, 390, 430]) {
  test(`navegación y tamaño táctil a ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 740 })
    await page.goto('/')
    const skip = page.getByRole('link', { name: 'Ir al contenido' })
    await expect(skip).toBeAttached()
    await page.keyboard.press('Tab')
    await expect(skip).toBeFocused()
    await expect(skip).toHaveCSS('outline-style', 'solid')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('main')).toBeFocused()

    const nav = page.getByRole('navigation', { name: 'Principal' })
    const labels = ['Hoy', 'Comidas', 'Progreso', 'Bienestar', 'Perfil']
    await expect(nav.getByRole('link')).toHaveText(labels)
    for (const name of labels) {
      const link = nav.getByRole('link', { name, exact: true })
      const box = await link.boundingBox()
      expect(box?.width).toBeGreaterThanOrEqual(44)
      expect(box?.height).toBeGreaterThanOrEqual(44)
      await link.click()
      await expect(nav.locator('a[aria-current="page"]')).toHaveText(name)
      await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
      await expect(page.getByText('Sección en preparación')).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    }
  })
}

test('reflow a 320px con tamaño raíz al 200%', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 480 })
  await page.goto('/demo')
  await page.addStyleTag({ content: 'html { font-size: 200% !important; }' })
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  const brand = page.getByRole('banner', { name: 'Ritmo' })
  const wordmark = brand.locator('span').last()
  await expect(brand.locator('span').first()).toBeHidden()
  await expect(wordmark).toHaveCSS('font-size', '104px')
  await expect(wordmark).toHaveCSS('white-space', 'nowrap')
  await expect(wordmark).toBeInViewport({ ratio: 1 })

  const nav = page.getByRole('navigation', { name: 'Principal' })
  await expect(nav).toHaveCSS('position', 'static')
  await expect(nav).not.toBeInViewport()
  const confirm = page.getByRole('button', { name: 'Confirmar ejemplo' })
  await confirm.click()
  await expect(page.getByRole('status')).toHaveText('Confirmado')
  const reset = page.getByRole('button', { name: 'Restablecer ejemplo' })
  await reset.focus()
  await expect(reset).toBeInViewport({ ratio: 1 })

  const labels = ['Hoy', 'Comidas', 'Progreso', 'Bienestar', 'Perfil']
  await expect(nav.getByRole('link')).toHaveText(labels)
  for (const label of labels) {
    const link = nav.getByRole('link', { name: label, exact: true })
    await page.keyboard.press('Tab')
    await expect(link).toBeFocused()
    await expect(link).toBeInViewport({ ratio: 1 })
    const box = await link.boundingBox()
    expect(box?.width).toBeGreaterThanOrEqual(44)
    expect(box?.height).toBeGreaterThanOrEqual(44)
    const labelFits = await link.evaluate((element) => {
      const text = element.lastChild!
      const range = document.createRange()
      range.selectNodeContents(text)
      const lines = range.getClientRects()
      const bounds = element.getBoundingClientRect()
      return lines.length === 1 && lines[0].left >= bounds.left && lines[0].right <= bounds.right
    })
    expect(labelFits).toBe(true)
  }
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Perfil', exact: true })).toBeInViewport()
  await expect(nav.locator('a[aria-current="page"]')).toHaveText('Perfil')
})

test('tema efectivo en todo el documento y actualizaciones del sistema', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/demo')
  const root = page.locator('html')
  const themeColor = page.locator('meta[name="theme-color"]')

  async function expectTheme(theme: 'light' | 'dark') {
    const [rgb, hex] = theme === 'dark'
      ? ['rgb(28, 32, 30)', '#1C201E']
      : ['rgb(247, 245, 239)', '#F7F5EF']
    await expect(root).toHaveCSS('background-color', rgb)
    await expect(root).toHaveCSS('color-scheme', theme)
    await expect(page.locator('body')).toHaveCSS('color-scheme', theme)
    await expect(themeColor).toHaveCount(1)
    await expect(themeColor).toHaveAttribute('content', new RegExp(`^${hex}$`, 'i'))
  }

  await expectTheme('dark')
  await page.getByRole('radio', { name: 'Claro', exact: true }).check()
  await expectTheme('light')
  await page.emulateMedia({ colorScheme: 'light' })
  await page.emulateMedia({ colorScheme: 'dark' })
  await expectTheme('light')
  await page.getByRole('radio', { name: 'Oscuro' }).check()
  await page.emulateMedia({ colorScheme: 'light' })
  await expectTheme('dark')
  await page.getByRole('radio', { name: 'Automático' }).check()
  await expectTheme('light')
  await page.emulateMedia({ colorScheme: 'dark' })
  await expectTheme('dark')
  await page.emulateMedia({ colorScheme: 'light' })
  await expectTheme('light')
  await page.getByRole('radio', { name: 'Oscuro' }).check()
  await page.reload()
  await expect(page.getByRole('radio', { name: 'Automático' })).toBeChecked()
  await expectTheme('light')
})

test('temas, cristal, fallback sólido y preferencias del sistema', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/demo')
  const shell = page.locator('.shell')
  const card = page.getByRole('region', { name: 'Apariencia' })
  await expect(shell).toHaveCSS('color-scheme', 'dark')
  await expect(card).toHaveCSS('background-color', 'rgba(255, 255, 255, 0.1)')
  await expect(card).toHaveCSS('backdrop-filter', 'blur(24px)')
  await page.getByRole('radio', { name: 'Claro', exact: true }).check()
  await expect(shell).toHaveCSS('color-scheme', 'light')
  await expect(card).toHaveCSS('background-color', 'rgba(255, 255, 255, 0.35)')
  await page.getByRole('checkbox', { name: 'Reducir transparencia' }).check()
  await expect(card).toHaveCSS('backdrop-filter', 'none')
  await expect(card).toHaveCSS('background-color', 'rgb(233, 231, 223)')
  await page.getByRole('radio', { name: 'Oscuro' }).check()
  await expect(card).toHaveCSS('background-color', 'rgb(51, 56, 49)')
  await page.getByRole('radio', { name: 'Automático' }).check()
  await page.getByRole('checkbox', { name: 'Reducir transparencia' }).uncheck()
  const session = await page.context().newCDPSession(page)
  await session.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }],
  })
  await expect(card).toHaveCSS('backdrop-filter', 'none')
  await session.detach()
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
  await expect(shell).toHaveCSS('color-scheme', 'light')

  // Use the same spinner class as a loading button without starting an update.
  const spinner = await page.evaluateHandle(() => {
    const element = document.createElement('span')
    element.className = 'spinner'
    document.querySelector('main')!.append(element)
    return element
  })
  const animation = () => spinner.evaluate((node) => getComputedStyle(node).animationName)
  expect(await animation()).toBe('none')
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  expect(await animation()).toBe('spin')
  await page.getByRole('checkbox', { name: 'Reducir movimiento' }).check()
  expect(await animation()).toBe('none')

  await page.reload()
  await expect(page.getByRole('radio', { name: 'Automático' })).toBeChecked()
  await expect(page.getByRole('checkbox', { name: 'Reducir transparencia' })).not.toBeChecked()
})

test('manifest, fuentes locales y rutas offline tras primera carga', async ({ page, context, baseURL }) => {
  const external: string[] = []
  page.on('request', (request) => {
    if (new URL(request.url()).origin !== baseURL) external.push(request.url())
  })
  await page.goto('/')
  const manifestPath = await page.locator('link[rel="manifest"]').getAttribute('href')
  const manifest = await page.evaluate(async (path) => (await fetch(path)).json(), manifestPath!)
  expect(manifest).toMatchObject({ name: 'Ritmo', lang: 'es-CO', display: 'standalone', scope: '/', start_url: '/' })
  expect(manifest.icons.map(({ sizes, purpose }: { sizes: string; purpose: string }) => [sizes, purpose]))
    .toEqual([['192x192', 'any'], ['512x512', 'any'], ['512x512', 'maskable']])
  for (const icon of manifest.icons) {
    const dimensions = await page.evaluate(async (src) => {
      const image = new Image()
      image.src = src
      await image.decode()
      return `${image.naturalWidth}x${image.naturalHeight}`
    }, icon.src)
    expect(dimensions).toBe(icon.sizes)
  }
  await page.waitForFunction(() => !!navigator.serviceWorker.controller)
  const precache = await page.evaluate(async () => {
    const names = await caches.keys()
    return (await Promise.all(names.map(async (name) => (await (await caches.open(name)).keys())))).flat()
      .map(({ url }) => new URL(url).pathname)
  })
  expect(precache.filter((path) => path.endsWith('.woff2'))).toHaveLength(3)
  expect(precache).toContain('/index.html')
  expect(precache.every((path) => /\.(html|css|js|woff2|png|webmanifest)$/.test(path))).toBe(true)

  await context.setOffline(true)
  await page.getByRole('link', { name: 'Comidas' }).click()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Comidas', exact: true })).toBeVisible()
  const fontCounts = await page.evaluate(async () => Promise.all([
    document.fonts.load('400 16px Jost', 'áéíóúüñ¿¡'),
    document.fonts.load('500 16px Jost', 'áéíóúüñ¿¡'),
    document.fonts.load('400 44px Sacramento', 'Ritmo'),
  ]).then((faces) => faces.map((set) => set.filter(({ status }) => status === 'loaded').length)))
  expect(fontCounts).toEqual([1, 1, 1])
  expect(await page.evaluate(async () => {
    try {
      await fetch('/api/example')
      return false
    } catch {
      return true
    }
  })).toBe(true)
  expect(external).toEqual([])
})

test('el worker actualizado espera confirmación y recarga solo la pestaña que confirma', async ({ page, context, baseURL }) => {
  // Serve the production output with a byte change in the worker to trigger a real update.
  let workerVersion = 1
  const server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url!, baseURL)
      const upstream = await fetch(url)
      response.writeHead(upstream.status, { 'Content-Type': upstream.headers.get('Content-Type') ?? 'text/plain' })
      const body = Buffer.from(await upstream.arrayBuffer())
      response.end(url.pathname === '/sw.js' ? Buffer.concat([body, Buffer.from(`\n// Revision ${workerVersion}\n`)]) : body)
    } catch {
      if (!response.headersSent) response.writeHead(502)
      response.end()
    }
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`
    await page.goto(url)
    await page.waitForFunction(() => !!navigator.serviceWorker.controller)
    const otherPage = await context.newPage()
    await otherPage.goto(url + 'demo')
    await otherPage.getByRole('radio', { name: 'Oscuro' }).check()
    await page.bringToFront()
    let navigations = 0
    page.on('framenavigated', (frame) => {
      if (frame === page.mainFrame()) navigations++
    })
    workerVersion++
    await page.evaluate(async () => (await navigator.serviceWorker.ready).update())
    const update = page.getByRole('button', { name: 'Actualizar y recargar' })
    await expect(update).toBeVisible()
    await page.getByRole('button', { name: 'Más tarde' }).click()
    await expect(update).toBeHidden()
    expect(navigations).toBe(0)
    await page.getByRole('button', { name: 'Ver actualización' }).click()
    const reloaded = page.waitForEvent('framenavigated', (frame) => frame === page.mainFrame())
    await update.click()
    await reloaded
    await expect(page.getByRole('heading', { name: 'Hoy', exact: true })).toBeVisible()
    await expect(update).toBeHidden()
    expect(navigations).toBe(1)
    await expect(otherPage.getByRole('radio', { name: 'Oscuro' })).toBeChecked()
  } finally {
    server.closeAllConnections()
    server.close()
  }
})
