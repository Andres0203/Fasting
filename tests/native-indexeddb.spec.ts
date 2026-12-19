import { expect, test } from '@playwright/test'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

declare global {
  interface Window {
    RitmoRepositories: typeof import('../apps/fasting/src/data/databases/local')
  }
}

const origin = 'https://ritmo-indexeddb.test'
const profile = {
  id: '11111111-1111-4111-8111-111111111111',
  displayName: null, birthDate: null, ageYears: null, ageRecordedAt: null,
  sexForCalculations: null, heightCm: null, activityLevel: null, timezone: 'America/Bogota',
}

let browserBundle: string

test.use({ serviceWorkers: 'block' })

test.beforeAll(async () => {
  const entry = fileURLToPath(new URL('../apps/fasting/src/data/databases/local.ts', import.meta.url))
  const result = await build({
    configFile: false,
    logLevel: 'error',
    build: {
      lib: { entry, name: 'RitmoRepositories', formats: ['iife'] },
      write: false,
    },
  })
  const files = [result].flat().flatMap(output => 'output' in output ? output.output : [])
  const script = files.find(file => file.type === 'chunk' && file.isEntry)
  if (!script || script.type !== 'chunk') throw new Error('Falta el script de los repositorios')
  browserBundle = script.code
})

test.beforeEach(async ({ context, page }) => {
  await context.route(origin + '/', route => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><html lang="es"><title>Pruebas IndexedDB</title><script src="/repositories.js"></script></html>',
  }))
  await context.route(origin + '/repositories.js', route => route.fulfill({
    contentType: 'text/javascript',
    body: browserBundle,
  }))
  await page.goto(origin)
})

test('persiste con IndexedDB nativo tras cerrar la conexión y el documento', async ({ page, context }) => {
  const stored = await page.evaluate(async input => {
    if (!(indexedDB instanceof IDBFactory) || (await indexedDB.databases()).length !== 0) {
      throw new Error('Se esperaba un origen de pruebas vacío con IndexedDB nativo')
    }
    const db = await window.RitmoRepositories.openHealth()
    try {
      return await db.profiles.create(input)
    } finally {
      db.close()
    }
  }, profile)
  await page.close()

  const reopened = await context.newPage()
  await reopened.goto(origin)
  const result = await reopened.evaluate(async id => {
    const db = await window.RitmoRepositories.openHealth()
    try {
      return { profile: await db.profiles.get(id), integrity: await db.checkIntegrity() }
    } finally {
      db.close()
    }
  }, profile.id)
  expect(stored).toMatchObject({ ...profile, revision: 1, createdAt: expect.stringMatching(/Z$/) })
  expect(result.profile).toEqual(stored)
  expect(result.integrity).toContainEqual({ table: 'profiles', checked: 1, invalid: 0 })
})

test('serializa escrituras concurrentes de dos conexiones nativas', async ({ page }) => {
  const result = await page.evaluate(async input => {
    const { openHealth } = window.RitmoRepositories
    const left = await openHealth()
    const right = await openHealth()
    try {
      const first = await left.profiles.create(input)
      const attempts = await Promise.allSettled([
        left.profiles.update(input.id, first.revision, { displayName: 'Ejemplo A' }),
        right.profiles.update(input.id, first.revision, { displayName: 'Ejemplo B' }),
      ])
      return {
        attempts: attempts.map(attempt => attempt.status === 'fulfilled'
          ? { saved: attempt.value }
          : { error: attempt.reason.code }),
        final: await right.profiles.get(input.id),
        first,
      }
    } finally {
      left.close()
      right.close()
    }
  }, profile)
  expect(result.attempts).toEqual(expect.arrayContaining([{ saved: result.final }, { error: 'CONFLICT' }]))
  expect(result.final).toMatchObject({ id: profile.id, revision: 2, createdAt: result.first.createdAt })
})

test('rechaza un esquema nativo superior y conserva los registros y la nueva estructura', async ({ page }) => {
  const result = await page.evaluate(async input => {
    const { openHealth } = window.RitmoRepositories
    const db = await openHealth()
    try {
      const saved = await db.profiles.create(input)
      const upgraded = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('ritmo-health', 20)
        request.onupgradeneeded = () => { request.result.createObjectStore('futureFixture') }
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
        request.onblocked = () => reject(new Error('La conexión anterior no se cerró en versionchange'))
      })
      try {
        const closedError = await db.profiles.get(input.id).then(() => null, error => error.code)
        const reopenError = await openHealth().then(connection => {
          connection.close()
          return null
        }, error => error.code)
        const preserved = await new Promise<unknown>((resolve, reject) => {
          const request = upgraded.transaction('profiles').objectStore('profiles').get(input.id)
          request.onsuccess = () => resolve(request.result)
          request.onerror = () => reject(request.error)
        })
        return {
          closedError, reopenError, preserved, saved, version: upgraded.version,
          hasFutureStore: upgraded.objectStoreNames.contains('futureFixture'),
        }
      } finally {
        upgraded.close()
      }
    } finally {
      db.close()
    }
  }, profile)
  expect(result).toMatchObject({
    closedError: 'SCHEMA_INCOMPATIBLE', reopenError: 'SCHEMA_INCOMPATIBLE', version: 20, hasFutureStore: true,
  })
  expect(result.preserved).toEqual(result.saved)
})
