import { expect, test, type Page } from '@playwright/test'
import { once } from 'node:events'
import { readFile, mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { extname, join } from 'node:path'
import { tmpdir } from 'node:os'
import { build } from 'vite'

const contentTypes: Record<string, string> = {
  '.js': 'text/javascript',
  '.html': 'text/html',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
}

async function buildRelease(outDir: string, release: string) {
  await build({
    logLevel: 'warn',
    build: { outDir },
    plugins: [{
      name: 'label-release-fixture',
      enforce: 'pre',
      transform(code, id) {
        if (id.endsWith('/src/journal/MealsRoute.tsx')) {
          return code.replace('>Comidas de hoy<', `>Comidas de hoy · versión ${release}<`)
        }
      },
    }],
  })
  const html = await readFile(join(outDir, 'index.html'), 'utf8')
  const script = html.match(/src="(\/assets\/[^"]+\.js)"/)?.[1]
  if (!script) throw new Error('El build no generó un módulo con hash')
  return script
}

async function snapshot(page: Page) {
  return page.evaluate(async () => {
    const { waiting, installing } = (await navigator.serviceWorker.getRegistration()) ?? {}
    return {
      waiting: waiting?.state ?? null,
      installing: installing?.state ?? null,
      script: document.querySelector<HTMLScriptElement>('script[type=module]')?.getAttribute('src'),
    }
  })
}

test('dos builds reales conservan la versión anterior hasta que salen sus clientes', async ({ context }) => {
  test.setTimeout(90_000)
  const root = await mkdtemp(join(tmpdir(), 'ritmo-releases-'))
  const a = join(root, 'a')
  const b = join(root, 'b')
  let deployed = a
  let failAsset: string | undefined
  const server = createServer(async (request, response) => {
    const { pathname } = new URL(request.url!, 'http://localhost')
    const path = ['/', '/demo', '/comidas'].includes(pathname) ? '/index.html' : pathname
    if (path === failAsset) {
      response.writeHead(503).end()
      return
    }
    if (!/^\/(?:index\.html|sw\.js|manifest\.webmanifest|(?:assets|icons)\/[\w.-]+)$/.test(path)) {
      response.writeHead(404).end()
      return
    }
    try {
      const body = await readFile(join(deployed, path))
      response.writeHead(200, { 'Content-Type': contentTypes[extname(path)], 'Cache-Control': 'no-store' })
      response.end(body)
    } catch {
      response.writeHead(404).end()
    }
  })
  try {
    const oldScript = await buildRelease(a, 'A')
    const newScript = await buildRelease(b, 'B')
    expect(oldScript).not.toBe(newScript)
    server.listen(0, '127.0.0.1')
    await once(server, 'listening')
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`

    const first = await context.newPage()
    await first.goto(url + '/')
    await first.evaluate(async () => { await navigator.serviceWorker.ready })
    await first.reload()
    await first.waitForFunction(() => !!navigator.serviceWorker.controller)

    const other = await context.newPage()
    await other.goto(url + '/demo?edicion=1')
    const sample = other.getByRole('combobox', { name: 'Muestra mineral' })
    await sample.selectOption('Piedra')
    expect((await snapshot(other)).script).toBe(oldScript)

    // Deploy B with a missing hashed asset. A remains functional and the UI can retry.
    failAsset = newScript
    deployed = b
    await first.evaluate(async () => { await (await navigator.serviceWorker.ready).update() })
    const retry = first.getByRole('button', { name: 'Reintentar comprobación' })
    await expect(retry).toBeVisible()
    expect((await snapshot(first)).script).toBe(oldScript)
    failAsset = undefined
    await retry.click()
    const prepare = (page: Page) => page.getByRole('button', { name: 'Preparar cierre para actualizar' })
    await expect(prepare(first)).toBeVisible()
    await expect(prepare(other)).toBeVisible()

    await other.getByRole('button', { name: 'Más tarde' }).click()
    await expect(prepare(other)).toBeHidden()
    await other.getByRole('button', { name: 'Ver actualización' }).click()
    await prepare(other).click()
    const dialog = other.getByRole('dialog', { name: 'Cambios pendientes' })
    await dialog.getByRole('button', { name: 'Seguir editando' }).click()
    await expect(sample).toHaveValue('Piedra')
    await expect(other.getByText('Cierra todas las pestañas', { exact: false })).toBeHidden()

    await prepare(first).click()
    await expect(first.getByText('Cierra todas las pestañas', { exact: false })).toBeVisible()
    expect((await snapshot(first)).waiting).toBe('installed')
    // Even a request from the legacy UI cannot bypass the browser's waiting phase.
    await first.evaluate(async () => {
      const registration = await navigator.serviceWorker.getRegistration()
      registration?.waiting?.postMessage({ type: 'SKIP_WAITING' })
    })
    expect((await fetch(url + oldScript)).status).toBe(404)
    await context.setOffline(true)
    await first.getByRole('link', { name: 'Comidas', exact: true }).click()
    await expect(first.getByText('Comidas de hoy · versión A')).toBeVisible()
    expect(await first.evaluate(async (path) => (await fetch(path)).ok, oldScript)).toBe(true)
    await first.close()
    expect((await snapshot(other)).waiting).toBe('installed')
    await expect(sample).toHaveValue('Piedra')

    await prepare(other).click()
    await dialog.getByRole('button', { name: 'Guardar y continuar' }).click()
    await expect(other.getByText('Cierra todas las pestañas', { exact: false })).toBeVisible()
    const nextWorker = context.serviceWorkers().at(-1)!
    await other.close()
    await expect.poll(() => nextWorker.evaluate(() => {
      const scope = globalThis as unknown as { registration: ServiceWorkerRegistration }
      return scope.registration.active?.state === 'activated' && !scope.registration.waiting
    })).toBe(true)

    const updated = await context.newPage()
    await updated.goto(url + '/comidas')
    await expect(updated.getByText('Comidas de hoy · versión B')).toBeVisible()
    expect((await snapshot(updated)).script).toBe(newScript)
    expect(await updated.evaluate(async (path) => (await fetch(path)).ok, newScript)).toBe(true)
  } finally {
    server.closeAllConnections()
    server.close()
    await rm(root, { recursive: true, force: true })
  }
})
