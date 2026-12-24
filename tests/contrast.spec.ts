import { expect, test, type Page } from '@playwright/test'

const textSelectors = 'main h1, .card h2, .card p, .status, legend, .choice, .button:enabled:not(.round-action), .island a'

async function measureTextContrast(page: Page, selectors: string) {
  await page.evaluate(() => document.fonts.ready)
  const targets = await page.locator(selectors).evaluateAll((elements) => elements.map((element) => {
    const color = getComputedStyle(element).color
    const rectangles = [...element.childNodes]
      .filter((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim())
      .flatMap((node) => {
        const range = document.createRange()
        range.selectNodeContents(node)
        return Array.from(range.getClientRects(), ({ left, top, right, bottom }) => {
          const hit = document.elementFromPoint((left + right) / 2, (top + bottom) / 2)
          if (!element.contains(hit)) throw new Error(`Texto cubierto o fuera de la vista: ${element.textContent}`)
          return { left, top, right, bottom }
        })
      })
    return { text: element.textContent!.trim(), color, rectangles }
  }))

  // Hide only the ink. Keep layout, backgrounds, backdrop filters and other layers intact.
  const style = await page.addStyleTag({
    content: `${selectors} {
      -webkit-text-fill-color: transparent !important;
      text-decoration-color: transparent !important;
    }`,
  })
  let screenshot: Buffer
  try {
    screenshot = await page.screenshot({ scale: 'css', animations: 'disabled' })
  } finally {
    await style.evaluate((element) => element.parentNode?.removeChild(element))
  }

  return page.evaluate(async ({ png, targets }) => {
    const bytes = Uint8Array.from(atob(png), (byte) => byte.charCodeAt(0))
    const image = await createImageBitmap(new Blob([bytes], { type: 'image/png' }))
    const canvas = new OffscreenCanvas(image.width, image.height)
    const context = canvas.getContext('2d')!
    context.drawImage(image, 0, 0)
    image.close()
    const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height)

    function luminance(red: number, green: number, blue: number) {
      const linear = (value: number) => {
        const srgb = value / 255
        return srgb <= 0.04045 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4
      }
      return 0.2126 * linear(red) + 0.7152 * linear(green) + 0.0722 * linear(blue)
    }

    return targets.map(({ text, color, rectangles }) => {
      const rgb = /^rgb\((\d+), (\d+), (\d+)\)$/.exec(color)
      if (!rgb || !rectangles.length) throw new Error(`Texto sin color opaco o sin rectángulo: ${text}`)
      const foreground = luminance(Number(rgb[1]), Number(rgb[2]), Number(rgb[3]))
      let minimum = Infinity
      let pixels = 0
      for (const { left, top, right, bottom } of rectangles) {
        if (left < 0 || top < 0 || right > width || bottom > height) {
          throw new Error(`Texto fuera de la captura: ${text}`)
        }
        for (let y = Math.ceil(top); y < Math.floor(bottom); y++) {
          for (let x = Math.ceil(left); x < Math.floor(right); x++) {
            const index = (y * width + x) * 4
            const background = luminance(data[index], data[index + 1], data[index + 2])
            const ratio = (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05)
            minimum = Math.min(minimum, ratio)
            pixels++
          }
        }
      }
      if (!pixels) throw new Error(`Sin píxeles de fondo para: ${text}`)
      return { text, color, pixels, minimum }
    })
  }, { png: screenshot.toString('base64'), targets })
}

for (const theme of ['light', 'dark'] as const) {
  for (const solid of [false, true]) {
    const surface = solid ? 'sólida' : 'translúcida'

    test(`contraste de texto · ${theme} · ${surface}`, async ({ page }, testInfo) => {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' })
      if (solid) {
        const session = await page.context().newCDPSession(page)
        await session.send('Emulation.setEmulatedMedia', {
          features: [
            { name: 'prefers-color-scheme', value: theme },
            { name: 'prefers-reduced-transparency', value: 'reduce' },
          ],
        })
      }

      const results = []
      for (const width of [320, 375, 390, 430]) {
        await page.setViewportSize({ width, height: 740 })
        for (const path of ['/', '/demo']) {
          // Text is measured without scrolling, and Hoy is much taller than the phone viewport.
          await page.setViewportSize({ width, height: path === '/' ? 2600 : 740 })
          await page.goto(path)
          // Hoy reads local data first; measure the settled content, not the loading text.
          if (path === '/') {
            await expect(page.getByRole('heading', { name: 'Historial de ayunos' })).toBeVisible()
            await expect(page.getByRole('button', { name: '+250 ml' })).toBeVisible()
            // Folded text is not on screen; open the history so it is measured too.
            await page.locator('summary', { has: page.getByRole('heading', { name: 'Historial de ayunos' }) }).click()
          }
          for (const element of [page.locator('.card').first(), page.getByRole('navigation')]) {
            await expect(element).toHaveCSS('backdrop-filter', solid ? 'none' : 'blur(24px)')
          }
          await expect(page.locator('html')).toHaveCSS('color-scheme', theme)

          const initial = await measureTextContrast(page, textSelectors)
          expect(initial.length).toBeGreaterThan(5)
          results.push({ width, path, state: 'inicial', samples: initial })
          if (path === '/demo') {
            await page.getByRole('button', { name: 'Confirmar ejemplo' }).click()
            const reset = page.getByRole('button', { name: 'Restablecer ejemplo' })
            await reset.evaluate((element) => element.scrollIntoView({ block: 'center' }))
            await expect(reset).toBeInViewport({ ratio: 1 })
            const samples = await measureTextContrast(page, '.status, .button-secondary:enabled')
            expect(samples.map(({ text }) => text)).toEqual(['Confirmado', 'Restablecer ejemplo'])
            results.push({ width, path, state: 'confirmado', samples })
          }
        }
      }

      const minimum = Math.min(...results.flatMap(({ samples }) => samples.map((item) => item.minimum)))
      await testInfo.attach('contraste', {
        contentType: 'application/json',
        body: JSON.stringify({ theme, surface, height: 740, minimum, results }, null, 2),
      })
      for (const { width, path, state, samples } of results) {
        const failures = samples.filter(({ minimum }) => minimum < 4.5)
        if (failures.length) console.log({ width, path, state, failures })
      }
      for (const result of results) for (const sample of result.samples) {
        if (sample.minimum < 4.5) console.log('BAJO', result.width, result.path, sample.text.slice(0, 80), sample.minimum.toFixed(2))
      }
      console.log(`Contraste mínimo ${theme}/${surface}: ${minimum.toFixed(2)}:1`)
      // A conservative common threshold also applies to the sampled headings.
      expect(minimum).toBeGreaterThanOrEqual(4.5)
    })
  }
}
