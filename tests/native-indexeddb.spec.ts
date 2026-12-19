import { chromium, expect, test as base, type BrowserContext } from '@playwright/test'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'vite'

declare global {
  interface Window {
    writeFromSnapshot: () => Promise<unknown>
    RitmoRepositories: typeof import('./fixtures/browser')
  }
}

const origin = 'https://ritmo-indexeddb.test'
const profile = {
  id: '11111111-1111-4111-8111-111111111111',
  displayName: null, birthDate: null, ageYears: null, ageRecordedAt: null,
  sexForCalculations: null, heightCm: null, activityLevel: null, timezone: 'America/Bogota',
}

let browserBundle: string

const test = base.extend({
  page: async ({ page, context }, use) => {
    await serveRepositories(context)
    await page.goto(origin)
    await use(page)
  },
})

test.use({ serviceWorkers: 'block' })

test.beforeAll(async () => {
  const entry = fileURLToPath(new URL('./fixtures/browser.ts', import.meta.url))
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

async function serveRepositories(context: BrowserContext) {
  await context.route(origin + '/', route => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><html lang="es"><title>Pruebas IndexedDB</title><script src="/repositories.js"></script></html>',
  }))
  await context.route(origin + '/repositories.js', route => route.fulfill({
    contentType: 'text/javascript',
    body: browserBundle,
  }))
}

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
        const request = indexedDB.open('ritmo-health', 30)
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
    closedError: 'SCHEMA_INCOMPATIBLE', reopenError: 'SCHEMA_INCOMPATIBLE', version: 30, hasFutureStore: true,
  })
  expect(result.preserved).toEqual(result.saved)
})

test('conserva una revisión tras cerrar y relanzar Chromium con el mismo perfil', async ({ browserName }) => {
  test.skip(browserName !== 'chromium', 'Este caso verifica el perfil persistente de Chromium')
  const directory = await mkdtemp(join(tmpdir(), 'ritmo-idb-profile-'))
  const launchOptions = {
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,
    serviceWorkers: 'block' as const,
  }
  async function withBrowser<T>(operation: (page: import('@playwright/test').Page) => Promise<T>) {
    const context = await chromium.launchPersistentContext(directory, launchOptions)
    try {
      await serveRepositories(context)
      const page = await context.newPage()
      await page.goto(origin)
      return await operation(page)
    } finally {
      await context.close()
    }
  }
  try {
    const saved = await withBrowser(page => page.evaluate(async input => {
      const db = await window.RitmoRepositories.openHealth()
      await db.profiles.create(input)
      const updated = await db.profiles.update(input.id, 1, { displayName: 'Reinicio sintético' })
      db.close()
      return updated
    }, profile))
    const reopened = await withBrowser(page => page.evaluate(async id => {
      const db = await window.RitmoRepositories.openHealth()
      const result = await db.profiles.get(id)
      db.close()
      return result
    }, profile.id))
    expect(reopened).toEqual(saved)
    expect(reopened).toMatchObject({ displayName: 'Reinicio sintético', revision: 2 })
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('rechaza una revisión obsoleta entre dos documentos independientes', async ({ page, context }) => {
  const other = await context.newPage()
  await other.goto(origin)
  await page.evaluate(async input => {
    const db = await window.RitmoRepositories.openHealth()
    await db.profiles.create(input)
    db.close()
  }, profile)
  const attempt = async (document: typeof page, displayName: string) => document.evaluate(async input => {
    const db = await window.RitmoRepositories.openHealth()
    try {
      const current = await db.profiles.get(input.id)
      window.writeFromSnapshot = async () => {
        try {
          return { saved: await db.profiles.update(input.id, current.revision, { displayName: input.displayName }) }
        } catch (error) {
          return { error: (error as { code: string }).code }
        } finally {
          db.close()
        }
      }
      return current.revision
    } catch (error) {
      db.close()
      throw error
    }
  }, { id: profile.id, displayName })
  expect(await Promise.all([attempt(page, 'Pestaña A'), attempt(other, 'Pestaña B')])).toEqual([1, 1])
  const results = await Promise.all([page, other].map(document => document.evaluate(() => window.writeFromSnapshot())))
  const stored = await other.evaluate(async id => {
    const db = await window.RitmoRepositories.openHealth()
    const row = await db.profiles.get(id)
    db.close()
    return row
  }, profile.id)
  expect(stored.revision).toBe(2)
  expect(results).toEqual(expect.arrayContaining([{ saved: stored }, { error: 'CONFLICT' }]))
})

test('revierte el consentimiento al colisionar el evento en IndexedDB nativo', async ({ page }) => {
  const result = await page.evaluate(async id => {
    const eventId = '22222222-2222-4222-8222-222222222222'
    let nextId = eventId
    let now = new Date('2026-12-18T10:00:00Z')
    const core = await window.RitmoRepositories.openCore({ newEventId: () => nextId, now: () => now })
    try {
      await core.consents.initialize(id, 'synthetic-v1')
      const before = await core.consents.change(id, 'sync.health', 1, true, 'synthetic-v1')
      const originalEvent = await core.consentEvents.get(eventId)
      now = new Date('2026-12-18T11:00:00Z')
      const code = await core.consents.change(id, 'sync.health', 2, false, 'synthetic-v2')
        .then(() => null, error => error.code)
      const after = await core.consents.get(id, 'sync.health')
      const events = await core.consentEvents.byProfile(id)
      nextId = '33333333-3333-4333-8333-333333333333'
      const revoked = await core.consents.change(id, 'sync.health', 2, false, 'synthetic-v2')
      return { before, after, originalEvent, events, code, revoked, retriedEvents: await core.consentEvents.byProfile(id) }
    } finally {
      core.close()
    }
  }, profile.id)
  expect(result.code).toBe('CONFLICT')
  expect(result.after).toEqual(result.before)
  expect(result.events).toEqual([result.originalEvent])
  expect(result.revoked).toMatchObject({ enabled: false, revision: 3, policyVersion: 'synthetic-v2' })
  expect(result.retriedEvents).toHaveLength(2)
})

test('detecta filas fuera del índice y mantiene las tres bases aisladas', async ({ page }) => {
  const result = await page.evaluate(async input => {
    const { openCore, openHealth, openKitchen } = window.RitmoRepositories
    const core = await openCore()
    const health = await openHealth()
    const kitchen = await openKitchen()
    try {
      await health.profiles.create(input)
      await core.appState.create({
        id: 'app', onboardingStatus: 'not_started', onboardingStep: null, onboardingVersion: 1, activeProfileId: input.id,
      })
      await kitchen.dietaryPreferences.create({
        profileId: input.id, dietType: null, customDietDescription: null,
        preferredFoods: null, dislikedFoods: null, excludedFoods: null, allergies: ['Ejemplo sintético'],
        intolerances: null, carbohydratePreference: null, cookingPreference: null,
        budgetPreference: null, maxPreparationMinutes: null,
      })
      const id = '33333333-3333-4333-8333-333333333333'
      const corrupt = { id, profileId: input.id, type: 'weight' }
      const raw = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open('ritmo-health')
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      })
      try {
        await new Promise<void>((resolve, reject) => {
          const tx = raw.transaction('measurements', 'readwrite')
          tx.objectStore('measurements').add(corrupt)
          tx.oncomplete = () => resolve()
          tx.onabort = () => reject(tx.error)
        })
        const domainReports = await Promise.all([core.checkIntegrity(), health.checkIntegrity(), kitchen.checkIntegrity()])
        const indexed = await health.measurements.byType(input.id, 'weight')
        const preserved = await new Promise<unknown>((resolve, reject) => {
          const request = raw.transaction('measurements').objectStore('measurements').get(id)
          request.onsuccess = () => resolve(request.result)
          request.onerror = () => reject(request.error)
        })
        return { domainReports, indexed, preserved, corrupt, names: (await indexedDB.databases()).map(db => db.name).sort() }
      } finally {
        raw.close()
      }
    } finally {
      core.close()
      health.close()
      kitchen.close()
    }
  }, profile)
  expect(result.names).toEqual(['ritmo-core', 'ritmo-health', 'ritmo-kitchen'])
  expect(result.indexed).toEqual([])
  expect(result.preserved).toEqual(result.corrupt)
  expect(result.domainReports.map(report => report.filter(row => row.checked > 0))).toEqual([
    [{ table: 'appState', checked: 1, invalid: 0 }],
    [{ table: 'profiles', checked: 1, invalid: 0 }, { table: 'measurements', checked: 1, invalid: 1 }],
    [{ table: 'dietaryPreferences', checked: 1, invalid: 0 }],
  ])
})

test('migra 1→3 en IndexedDB nativo y conserva el registro tras reabrir', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { migrateDatabase, migrationFixture, openDatabase, originalRow } = window.RitmoRepositories
    const definition = migrationFixture('native-migration')
    const initial = await openDatabase(definition, 1)
    await initial.db.table('entries').add(originalRow)
    await migrateDatabase(definition, 3)
    const closed = !initial.db.isOpen()
    const final = await openDatabase(definition, 3)
    try {
      return {
        closed, version: final.db.backendDB().version,
        rows: await final.db.table('entries').where('stage').equals(3).toArray(),
        history: await final.db.table('history').toArray(),
      }
    } finally {
      final.close()
    }
  })
  expect(result).toEqual({
    closed: true, version: 30,
    rows: [{ id: 'fixture', label: 'synthetic', stage: 3 }],
    history: [{ id: 'v2' }, { id: 'v3' }],
  })
})

test('revierte tablas, índices y filas en Chromium nativo y admite un reintento', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { migrateDatabase, migrationFixture, observeMigration, openDatabase, originalRow } = window.RitmoRepositories
    const name = 'native-migration-rollback'
    const definition = migrationFixture(name)
    const initial = await openDatabase(definition, 1)
    await initial.db.table('entries').add(originalRow)

    const failed = observeMigration(factory => migrateDatabase(migrationFixture(name, 'UnknownError'), 3, factory))
    const failure = await failed.result
      .then(() => null, error => ({ code: error.code, message: error.message }))
      .finally(() => initial.close())
    await failed.terminal
    const restored = await openDatabase(definition, 1)
    let rolledBack
    try {
      const native = restored.db.backendDB()
      const entries = restored.db.table('entries')
      // IndexedDB queues this read-only inspection in rw mode behind earlier
      // transactions on entries, including the structural check at open.
      rolledBack = await restored.db.transaction('rw', entries, async tx => ({
        version: native.version, stores: [...native.objectStoreNames],
        indexes: [...tx.idbtrans.objectStore('entries').indexNames],
        rows: await entries.toArray(),
      }))
    } finally {
      restored.close()
    }
    await migrateDatabase(definition, 3)
    const final = await openDatabase(definition, 3)
    try {
      return { failure, rolledBack, history: await final.db.table('history').toArray() }
    } finally {
      final.close()
    }
  })
  expect(result.failure).toMatchObject({ code: 'TRANSACTION_FAILED', message: expect.not.stringContaining('synthetic migration detail') })
  expect(result.rolledBack).toEqual({ version: 10, stores: ['entries'], indexes: [], rows: [{ id: 'fixture', label: 'synthetic' }] })
  expect(result.history).toEqual([{ id: 'v2' }, { id: 'v3' }])
})

test('IndexedDB nativo revierte un aborto explícito y preserva el rechazo de un bloqueo tardío', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { migrateDatabase, migrationFixture, observeMigration, openDatabase, originalRow } = window.RitmoRepositories
    const definition = migrationFixture('native-migration-event-order')
    const initial = await openDatabase(definition, 1)
    await initial.db.table('entries').add(originalRow)

    const aborted = observeMigration(factory => migrateDatabase(migrationFixture(definition.name, 'abort'), 3, factory))
    const abortCode = await aborted.result.then(() => null, error => error.code).finally(() => initial.close())
    await aborted.terminal
    const holder = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(definition.name, 10)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const blocked = observeMigration(factory => migrateDatabase(definition, 3, factory))
    const blockedCode = await blocked.result.then(() => null, error => error.code).finally(() => holder.close())
    await blocked.terminal

    const restored = await openDatabase(definition, 1)
    let inspection
    try {
      const db = restored.db.backendDB()
      const entries = restored.db.table('entries')
      inspection = await restored.db.transaction('rw', entries, async tx => ({
        rows: await entries.toArray(),
        structure: {
          version: db.version, stores: [...db.objectStoreNames],
          indexes: [...tx.idbtrans.objectStore('entries').indexNames],
        },
      }))
      await migrateDatabase(definition, 3)
    } finally {
      restored.close()
    }
    const reopened = await openDatabase(definition, 3)
    try {
      return {
        abortCode, blockedCode, ...inspection, history: await reopened.db.table('history').toArray(),
        aborted: aborted.events, blocked: blocked.events,
      }
    } finally {
      reopened.close()
    }
  })
  expect(result).toEqual({
    abortCode: 'TRANSACTION_FAILED', blockedCode: 'DATABASE_BLOCKED',
    aborted: ['upgrade', 'abort', 'AbortError'], blocked: ['blocked', 'upgrade', 'abort', 'AbortError'],
    rows: [{ id: 'fixture', label: 'synthetic' }],
    structure: { version: 10, stores: ['entries'], indexes: [] },
    history: [{ id: 'v2' }, { id: 'v3' }],
  })
})

test('persiste borradores incompletos nativos y rechaza escrituras obsoletas entre documentos', async ({ page, context }) => {
  const id = '11111111-1111-4111-8111-111111111111'
  const initial = await page.evaluate(async profileId => {
    const { openHealth, openKitchen } = window.RitmoRepositories
    const health = await openHealth()
    const kitchen = await openKitchen()
    try {
      const personal = await health.drafts.create({
        id: '22222222-2222-4222-8222-222222222222', profileId, formKey: 'personal_profile',
        payload: { ageYears: 25 }, baseRevisions: { profile: null },
      })
      const dietary = await kitchen.drafts.create({
        id: '33333333-3333-4333-8333-333333333333', profileId, formKey: 'dietary_preferences',
        payload: { excludedFoods: [] }, baseRevisions: { profile: null, record: null },
      })
      return { personal, dietary }
    } finally {
      health.close()
      kitchen.close()
    }
  }, id)
  await page.close()
  const left = await context.newPage()
  const right = await context.newPage()
  await Promise.all([left.goto(origin), right.goto(origin)])
  const restored = await left.evaluate(async profileId => {
    const { openHealth, openKitchen } = window.RitmoRepositories
    const health = await openHealth()
    const kitchen = await openKitchen()
    try {
      return {
        personal: await health.drafts.get(profileId, 'personal_profile'),
        dietary: await kitchen.drafts.get(profileId, 'dietary_preferences'),
        profiles: await health.profiles.get(profileId).then(() => 'present', error => error.code),
      }
    } finally {
      health.close()
      kitchen.close()
    }
  }, id)
  expect(restored).toEqual({ ...initial, profiles: 'NOT_FOUND' })

  const expected = { id: initial.personal.id, revision: initial.personal.revision }
  const outcomes = await Promise.all([left, right].map((document, index) => document.evaluate(async args => {
    const health = await window.RitmoRepositories.openHealth()
    try {
      return await health.drafts.update(args.expected, {
        id: args.expected.id, profileId: args.profileId, formKey: 'personal_profile',
        payload: { ageYears: 25, displayName: args.name }, baseRevisions: { profile: null },
      }).then(row => ({ revision: row.revision }), error => ({ code: error.code }))
    } finally {
      health.close()
    }
  }, { profileId: id, expected, name: 'Edición ' + index })))
  expect(outcomes).toEqual(expect.arrayContaining([{ revision: 2 }, { code: 'CONFLICT' }]))
})

test('migra Health y Kitchen de producción por separado y conserva los registros y borradores', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const {
      definitions, migrateHealth, migrateKitchen, migrationRecords, openDatabase, openHealth, openKitchen, openCore,
    } = window.RitmoRepositories
    const legacyHealth = await openDatabase(definitions.health, 1)
    const legacyKitchen = await openDatabase(definitions.kitchen, 1)
    await legacyHealth.db.table('profiles').add(migrationRecords.profile)
    await legacyHealth.db.table('drafts').add(migrationRecords.healthDraft)
    await legacyKitchen.db.table('dietaryPreferences').add(migrationRecords.dietary)
    await legacyKitchen.db.table('drafts').add(migrationRecords.kitchenDraft)
    legacyKitchen.close()
    const beforeKitchen = await openKitchen().then(connection => {
      connection.close()
      return null
    }, error => error.code)

    await migrateHealth()
    const closed = !legacyHealth.db.isOpen()
    const oldClient = await openDatabase(definitions.health, 1).then(connection => {
      connection.close()
      return null
    }, error => error.code)
    const partialVersions = (await indexedDB.databases()).map(db => db.version).sort()
    await migrateHealth()
    await migrateKitchen()

    const [health, kitchen, core] = await Promise.all([openHealth(), openKitchen(), openCore()])
    const { profile, dietary, healthDraft, kitchenDraft } = migrationRecords
    try {
      return {
        beforeKitchen, partialVersions, closed, oldClient,
        data: [
          await health.profiles.get(profile.id), await kitchen.dietaryPreferences.get(profile.id),
          await health.drafts.get(profile.id, 'personal_profile'), await kitchen.drafts.get(profile.id, 'dietary_preferences'),
        ],
        expected: [profile, dietary, healthDraft, kitchenDraft],
        finalVersions: (await indexedDB.databases()).map(db => db.version).sort(),
        tables: (await Promise.all([core.checkIntegrity(), health.checkIntegrity(), kitchen.checkIntegrity()])).map(report => report.length),
      }
    } finally {
      health.close()
      kitchen.close()
      core.close()
    }
  })
  expect(result).toMatchObject({
    beforeKitchen: 'SCHEMA_INCOMPATIBLE', partialVersions: [10, 20], closed: true, oldClient: 'SCHEMA_INCOMPATIBLE',
    finalVersions: [10, 20, 20], tables: [7, 8, 4],
  })
  expect(result.data).toEqual(result.expected)
})

test('mantiene Kitchen v1 ante bloqueo y rollback del segundo store y admite reintento en Chromium', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { definitions, migrateKitchen, migrationRecords, observeMigration, openDatabase } = window.RitmoRepositories
    const old = await openDatabase(definitions.kitchen, 1)
    await old.db.table('drafts').add(migrationRecords.kitchenDraft)
    old.close()
    const holder = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(definitions.kitchen.name, 10)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const blockedMigration = observeMigration(migrateKitchen)
    const blocked = await blockedMigration.result.then(() => null, error => error.code).finally(() => holder.close())
    // A rejected blocked request is still queued by IndexedDB. Separate this
    // phase from quota injection and later opens using the native terminal event.
    await blockedMigration.terminal
    // Observe the version without creating a new read-only connection just
    // before the next upgrade. Such a connection can still be closing.
    const afterBlocked = (await indexedDB.databases()).find(database => database.name === definitions.kitchen.name)?.version

    const nativeCreate = IDBDatabase.prototype.createObjectStore
    IDBDatabase.prototype.createObjectStore = function (table, options) {
      if (this.name === definitions.kitchen.name && table === 'operationReceipts') {
        throw new DOMException('synthetic failure', 'QuotaExceededError')
      }
      return nativeCreate.call(this, table, options)
    }
    const quotaMigration = observeMigration(migrateKitchen)
    const rollback = await quotaMigration.result.then(() => null, error => error.code).finally(() => {
      IDBDatabase.prototype.createObjectStore = nativeCreate
    })
    await quotaMigration.terminal
    const restored = await openDatabase(definitions.kitchen, 1)
    let inspected
    try {
      // Join all earlier reads, including the structural check from openDatabase.
      // This transaction only reads. Leave versionchange to close the idle client.
      inspected = await restored.db.transaction('rw', restored.db.tables, async () => ({
        tables: [...restored.db.backendDB().objectStoreNames],
        draft: await restored.db.table('drafts').get(migrationRecords.kitchenDraft.id),
      }))
      await migrateKitchen()
    } finally {
      restored.close()
    }

    const target = await openDatabase(definitions.kitchen, 2)
    try {
      return {
        blocked, rollback, afterBlocked, ...inspected, expected: migrationRecords.kitchenDraft, version: target.db.backendDB().version,
        blockedEvents: blockedMigration.events, quotaEvents: quotaMigration.events,
      }
    } finally {
      target.close()
    }
  })
  expect(result).toMatchObject({ blocked: 'DATABASE_BLOCKED', rollback: 'QUOTA_EXCEEDED',
    afterBlocked: 10, tables: ['dietaryPreferences', 'drafts'], version: 20,
    blockedEvents: ['blocked', 'upgrade', 'abort', 'AbortError'], quotaEvents: ['upgrade', 'abort', 'AbortError'],
  })
  expect(result.draft).toEqual(result.expected)
})

test('prepara desde dos pestañas y conserva el staging y comprobante inmutables al reabrir', async ({ page, context }) => {
  const unexpectedRequests: string[] = []
  context.on('request', request => {
    if (!request.url().startsWith(origin + '/')) unexpectedRequests.push(request.url())
  })
  const initial = await page.evaluate(async () => {
    const { operationInput, openCore } = window.RitmoRepositories
    const core = await openCore()
    try {
      return await core.operations.create(operationInput)
    } finally {
      core.close()
    }
  })
  const other = await context.newPage()
  await other.goto(origin)
  const outcomes = await Promise.all([page, other].map(document => document.evaluate(async operation => {
    const { openCore, openHealth, prepareCoreInput, prepareHealthInput } = window.RitmoRepositories
    const [core, health] = await Promise.all([openCore(), openHealth()])
    try {
      const [local, sensitive] = await Promise.all([
        core.operationStaging.prepare(operation.revision, prepareCoreInput),
        health.operationStaging.prepare(operation, prepareHealthInput),
      ])
      return { local, sensitive }
    } finally {
      core.close()
      health.close()
    }
  }, initial)))
  expect(outcomes[0]).toEqual(outcomes[1])

  const result = await other.evaluate(async operation => {
    const {
      definitions, openDatabase, openCore, openHealth, openKitchen, canonicalJson, sha256,
      insertReceiptInTransaction, prepareHealthInput,
    } = window.RitmoRepositories
    const [core, health, kitchen, native] = await Promise.all([
      openCore(), openHealth(), openKitchen(), openDatabase(definitions.health, 2),
    ])
    try {
      const staged = await health.operationStaging.get(operation.id)
      const hash = await sha256(canonicalJson(staged))
      const receipt = {
        operationId: operation.id, profileId: operation.profileId, operationType: operation.type, schemaVersion: 1,
        domain: 'health', stagingHash: hash, appliedAt: '2026-12-18T12:00:00Z', fencingToken: 1,
        effects: [{ entityType: 'profile', entityId: operation.profileId, action: 'create', previousRevision: null, resultingRevision: 1 }],
      } as const
      const input = { ...receipt, effects: [...receipt.effects] }
      const table = native.db.table('operationReceipts')
      const insert = () => native.db.transaction('rw', table, tx => insertReceiptInTransaction(tx, input))
      const first = await insert()
      const repeated = await insert()
      const changed = await native.db.transaction('rw', table, tx => insertReceiptInTransaction(tx, {
        ...input, fencingToken: 2,
      })).then(() => null, error => error.code)

      // Synthetic evidence only. No lease was acquired and no profile was written.
      await health.operationReceipts.verify({ ...operation, fencingToken: 2 })
      const conflicting = await health.operationStaging.prepare(operation, {
        ...prepareHealthInput, payload: prepareHealthInput.payload.map(change => ({
          ...change, record: { ...change.record, heightCm: 172 },
        })),
      }).then(() => null, error => error.code)
      const coreRecord = await core.operations.get(operation.id)
      return {
        changed, conflicting, repeated: canonicalJson(first) === canonicalJson(repeated),
        coreRevision: coreRecord.revision, coreContainsDigest: canonicalJson(coreRecord).includes(hash),
        coreContainsHealth: canonicalJson(coreRecord).includes('heightCm'),
        kitchenCount: (await kitchen.operationStaging.listByProfile(operation.profileId)).length,
        definitive: await health.profiles.get(operation.profileId).then(() => null, error => error.code),
      }
    } finally {
      for (const connection of [core, health, kitchen, native]) connection.close()
    }
  }, initial)
  expect(result).toEqual({
    changed: 'RECOVERY_REQUIRED', conflicting: 'CONFLICT', repeated: true, coreRevision: 2,
    coreContainsDigest: false, coreContainsHealth: false, kitchenCount: 0, definitive: 'NOT_FOUND',
  })
  const updates = await Promise.all([page, other].map(document => document.evaluate(async id => {
    const core = await window.RitmoRepositories.openCore()
    try {
      return await core.operations.updateExecution(id, 2, { lastErrorCode: 'STORAGE_UNAVAILABLE' })
        .then(operation => ({ revision: operation.revision }), error => ({ code: error.code }))
    } finally {
      core.close()
    }
  }, initial.id)))
  expect(updates).toEqual(expect.arrayContaining([{ revision: 3 }, { code: 'CONFLICT' }]))
  await other.reload()
  const persisted = await other.evaluate(async operation => {
    const { openCore, openHealth } = window.RitmoRepositories
    const [core, health] = await Promise.all([openCore(), openHealth()])
    try {
      await health.operationReceipts.verify({ ...operation, fencingToken: 2 })
      return {
        local: await core.operationStaging.get(operation.id),
        sensitive: await health.operationStaging.get(operation.id),
        receiptCount: (await health.operationReceipts.listByProfile(operation.profileId)).length,
      }
    } finally {
      core.close()
      health.close()
    }
  }, initial)
  expect(persisted).toEqual({ ...outcomes[0], receiptCount: 1 })
  expect(unexpectedRequests).toEqual([])
})

test('aplica Health una sola vez desde dos pestañas y reconoce la evidencia al recargar', async ({ page, context }) => {
  const external: string[] = []
  context.on('request', request => {
    if (!request.url().startsWith(origin + '/')) external.push(request.url())
  })
  await page.evaluate(async () => {
    const { definitions, healthStage, openDatabase } = window.RitmoRepositories
    const health = await openDatabase(definitions.health, 2)
    try {
      await health.db.table('operationStaging').add(healthStage)
    } finally {
      health.close()
    }
  })
  const other = await context.newPage()
  await other.goto(origin)
  const statuses = await Promise.all([page, other].map(document => document.evaluate(async () => {
    const { definitions, healthStage, openDatabase, localScenario, applySyntheticHealth } = window.RitmoRepositories
    const health = await openDatabase(definitions.health, 2)
    try {
      return await applySyntheticHealth(health.db, localScenario(healthStage).context)
    } finally {
      health.close()
    }
  })))
  expect(statuses.sort()).toEqual(['already_applied', 'applied'])
  await page.close()
  await other.reload()
  const persisted = await other.evaluate(async () => {
    const { definitions, healthStage, openDatabase, localScenario, applySyntheticHealth, verifyLocalHealth } = window.RitmoRepositories
    const health = await openDatabase(definitions.health, 2)
    try {
      const { context } = localScenario(healthStage)
      await verifyLocalHealth(health.db, context.operation)
      return {
        status: await applySyntheticHealth(health.db, context),
        profiles: await health.db.table('profiles').count(),
        goals: await health.db.table('goals').count(),
        measurements: await health.db.table('measurements').count(),
        receipts: await health.db.table('operationReceipts').count(),
        databases: (await indexedDB.databases()).map(database => database.name),
      }
    } finally {
      health.close()
    }
  })
  expect(persisted).toEqual({
    status: 'already_applied', profiles: 1, goals: 1, measurements: 1, receipts: 1, databases: ['ritmo-health'],
  })
  expect(external).toEqual([])
})

test('revierte Kitchen al fallar el comprobante y reconoce un reintento después del commit', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { definitions, kitchenStage, openDatabase, applySyntheticKitchen, localScenario } = window.RitmoRepositories
    const kitchen = await openDatabase(definitions.kitchen, 2)
    try {
      await kitchen.db.table('operationStaging').add(kitchenStage)
      const { context } = localScenario(kitchenStage)
      const original = IDBObjectStore.prototype.add
      let wroteDietary = false
      let effectBeforeReceipt = false
      IDBObjectStore.prototype.add = function (value, key) {
        if (this.name === 'operationReceipts') {
          effectBeforeReceipt = wroteDietary
          throw new DOMException('Synthetic quota failure', 'QuotaExceededError')
        }
        const request = original.call(this, value, key)
        if (this.name === 'dietaryPreferences') request.addEventListener('success', () => { wroteDietary = true })
        return request
      }
      const failure = await applySyntheticKitchen(kitchen.db, context)
        .then(() => null, error => ({ code: error.code, message: error.message }))
        .finally(() => { IDBObjectStore.prototype.add = original })
      const rolledBack = {
        records: await kitchen.db.table('dietaryPreferences').count(),
        receipts: await kitchen.db.table('operationReceipts').count(),
        staging: await kitchen.db.table('operationStaging').count(),
      }
      const applied = await applySyntheticKitchen(kitchen.db, context)
      return { failure, effectBeforeReceipt, rolledBack, applied }
    } finally {
      kitchen.close()
    }
  })
  expect(result).toMatchObject({
    failure: { code: 'QUOTA_EXCEEDED', message: expect.not.stringContaining('Synthetic quota failure') },
    effectBeforeReceipt: true, rolledBack: { records: 0, receipts: 0, staging: 1 }, applied: 'applied',
  })
  await page.reload()
  const recovered = await page.evaluate(async () => {
    const { definitions, kitchenStage, openDatabase, applySyntheticKitchen, localScenario } = window.RitmoRepositories
    const kitchen = await openDatabase(definitions.kitchen, 2)
    try {
      return {
        status: await applySyntheticKitchen(kitchen.db, localScenario(kitchenStage).context),
        receipts: await kitchen.db.table('operationReceipts').count(),
      }
    } finally {
      kitchen.close()
    }
  })
  expect(recovered).toEqual({ status: 'already_applied', receipts: 1 })
})

test('Core serializa dos pestañas y reconoce el comprobante con contexto vigente tras recargar', async ({ page, context }) => {
  const requests: string[] = []
  context.on('request', request => {
    if (!request.url().startsWith(origin + '/')) requests.push(request.url())
  })
  await page.evaluate(async () => {
    const { definitions, openDatabase, coreFixture, coreRoutine } = window.RitmoRepositories
    const core = await openDatabase(definitions.core, 1)
    try {
      await core.db.table('operations').add(coreFixture('update').operation)
      await core.db.table('preferences').add({ ...coreRoutine, metricsHidden: true, revision: 1, usualMealCount: null })
    } finally {
      core.close()
    }
  })
  const other = await context.newPage()
  await other.goto(origin)
  const results = await Promise.all([page, other].map(document => document.evaluate(async () => {
    const { applySyntheticCore, definitions, openDatabase, coreFixture } = window.RitmoRepositories
    const core = await openDatabase(definitions.core, 1)
    try {
      return await applySyntheticCore(core.db, coreFixture('update').context)
        .then(status => status, error => error.code)
    } finally {
      core.close()
    }
  })))
  expect(results.sort()).toEqual(['CONFLICT', 'applied'])
  await page.close()
  await other.reload()
  const persisted = await other.evaluate(async () => {
    const { definitions, openDatabase, coreId, coreProfileId, coreFixture, applySyntheticCore, verifyLocalCore } = window.RitmoRepositories
    const core = await openDatabase(definitions.core, 1)
    try {
      const operation = await core.db.table('operations').get(coreId)
      await verifyLocalCore(core.db, coreId)
      return {
        status: await applySyntheticCore(core.db, { ...coreFixture('update').context, operation }),
        revision: operation.revision,
        receipt: operation.coreReceipt.domain,
        metrics: await core.db.table('preferences').get(coreProfileId).then(row => row.metricsHidden),
        consent: await core.db.table('consents').count(),
        state: await core.db.table('appState').count(),
        databases: (await indexedDB.databases()).map(db => db.name),
      }
    } finally {
      core.close()
    }
  })
  expect(persisted).toEqual({
    status: 'already_applied', revision: 5, receipt: 'core', metrics: true, consent: 0, state: 0,
    databases: ['ritmo-core'],
  })
  expect(requests).toEqual([])
})

test('Core revierte la preferencia ya escrita si falla la actualización de operación y comprobante', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const { definitions, openDatabase, coreFixture, coreId, applySyntheticCore } = window.RitmoRepositories
    const core = await openDatabase(definitions.core, 1)
    const { context, operation } = coreFixture()
    try {
      await core.db.table('operations').add(operation)
      const add = IDBObjectStore.prototype.add
      const put = IDBObjectStore.prototype.put
      let written = false
      let writtenBeforeFailure = false
      IDBObjectStore.prototype.add = function (value, key) {
        const request = add.call(this, value, key)
        if (this.name === 'preferences') request.addEventListener('success', () => { written = true })
        return request
      }
      IDBObjectStore.prototype.put = function (value, key) {
        if (this.name === 'operations') {
          writtenBeforeFailure = written
          throw new DOMException('Synthetic quota Core', 'QuotaExceededError')
        }
        return put.call(this, value, key)
      }
      const failure = await applySyntheticCore(core.db, context).then(() => null, error => error.code).finally(() => {
        IDBObjectStore.prototype.add = add
        IDBObjectStore.prototype.put = put
      })
      const restored = await core.db.table('operations').get(coreId)
      const preferences = await core.db.table('preferences').count()
      const retried = await applySyntheticCore(core.db, context)
      return { failure, writtenBeforeFailure, restored, original: operation, preferences, retried }
    } finally {
      core.close()
    }
  })
  expect(result).toMatchObject({ failure: 'QUOTA_EXCEEDED', writtenBeforeFailure: true, preferences: 0, retried: 'applied' })
  expect(result.restored).toEqual(result.original)
})

test('una revocación en otra pestaña invalida el grant preparado durante SHA-256 y persiste tras recargar', async ({ page, context }) => {
  const unexpected: string[] = []
  context.on('request', request => {
    if (!request.url().startsWith(origin + '/')) unexpected.push(request.url())
  })
  const other = await context.newPage()
  await other.goto(origin)
  const response = page.evaluate(async () => {
    const { definitions, openDatabase, applySyntheticCore, consentChange, consentFixture } = window.RitmoRepositories
    const core = await openDatabase(definitions.core, 1)
    const grant = consentFixture(1, consentChange({ intent: 'grant', key: 'sync.health', event: 1 }))
    const digest = crypto.subtle.digest
    try {
      await core.db.table('operations').add(grant.operation)
      crypto.subtle.digest = async function (algorithm, data) {
        await new Promise<void>(resolve => {
          document.addEventListener('resume-synthetic-digest', () => resolve(), { once: true })
          document.documentElement.dataset.digestPending = 'true'
        })
        return digest.call(this, algorithm, data)
      }
      return await applySyntheticCore(core.db, grant.context).then(status => status, error => error.code)
    } finally {
      crypto.subtle.digest = digest
      core.close()
    }
  })
  try {
    await expect(page.locator('html')).toHaveAttribute('data-digest-pending', 'true')
    const applied = await other.evaluate(async () => {
      const { definitions, openDatabase, applySyntheticCore, consentChange, consentFixture } = window.RitmoRepositories
      const core = await openDatabase(definitions.core, 1)
      const revoke = consentFixture(2, consentChange({ intent: 'revoke', key: 'sync.health', event: 2 }))
      try {
        await core.db.table('operations').add(revoke.operation)
        return await applySyntheticCore(core.db, revoke.context)
      } finally {
        core.close()
      }
    })
    expect(applied).toBe('applied')
  } finally {
    await page.evaluate(() => document.dispatchEvent(new Event('resume-synthetic-digest')))
    expect(await response).toBe('CONFLICT')
  }
  await page.close()
  await other.reload()
  const persisted = await other.evaluate(async () => {
    const {
      definitions, openDatabase, applySyntheticCore, verifyLocalCore, consentChange, consentFixture, coreProfileId,
    } = window.RitmoRepositories
    const core = await openDatabase(definitions.core, 1)
    const revoke = consentChange({ intent: 'revoke', key: 'sync.health', event: 2 })
    const { context } = consentFixture(2, revoke)
    const { operation: grant } = consentFixture(1, consentChange({ intent: 'grant', key: 'sync.health', event: 1 }))
    try {
      const operation = await core.db.table('operations').get(context.operation.id)
      await verifyLocalCore(core.db, operation.id)
      const status = await applySyntheticCore(core.db, { ...context, operation })
      const consent = await core.db.table('consents').get([coreProfileId, 'sync.health'])
      const events = await core.db.table('consentEvents').toArray()
      const grantUnchanged = !(await core.db.table('operations').get(grant.id)).coreReceipt
      const unchanged = (await core.db.table('operations').get(operation.id)).revision === operation.revision
      return {
        status, consent, events, grantUnchanged, unchanged,
        databases: (await indexedDB.databases()).map(database => database.name),
        caches: await caches.keys(),
      }
    } finally {
      core.close()
    }
  })
  expect(persisted).toMatchObject({
    status: 'already_applied', consent: { enabled: false, revision: 1 },
    events: [{ previousValue: false, newValue: false }], grantUnchanged: true, unchanged: true,
    databases: ['ritmo-core'], caches: [],
  })
  expect(persisted.events).toHaveLength(1)
  expect(unexpected).toEqual([])
})

test('IndexedDB nativo revierte consentimientos, eventos y rutina si falla el comprobante', async ({ page }) => {
  const result = await page.evaluate(async () => {
    const {
      definitions, openDatabase, applySyntheticCore, verifyLocalCore, consentChange, consentFixture,
      coreFixture, coreProfileId, coreRoutine, consentRecord,
    } = window.RitmoRepositories
    const core = await openDatabase(definitions.core, 1)
    const routine = coreFixture('update').operation.coreStaging!.payload[0]
    const previous = consentRecord('sync.health', { enabled: true })
    const revoke = consentChange({ intent: 'revoke', key: 'sync.health', previous, event: 1 })
    const grant = consentChange({ intent: 'grant', key: 'backup.health', event: 2 })
    const { context, operation } = consentFixture(1, routine, revoke, grant)
    const originalRoutine = { ...coreRoutine, metricsHidden: true, revision: 1, usualMealCount: null }
    const first = core.db.table('consents')
    const events = core.db.table('consentEvents')
    const preferences = core.db.table('preferences')
    const operations = core.db.table('operations')
    try {
      await operations.add(operation)
      await first.add(previous)
      await preferences.add(originalRoutine)
      const add = IDBObjectStore.prototype.add
      const put = IDBObjectStore.prototype.put
      let eventsWritten = 0
      IDBObjectStore.prototype.add = function (value, key) {
        const request = add.call(this, value, key)
        if (this.name === 'consentEvents') request.addEventListener('success', () => { eventsWritten += 1 })
        return request
      }
      IDBObjectStore.prototype.put = function (value, key) {
        if (this.name === 'operations') throw new DOMException('Synthetic native quota', 'QuotaExceededError')
        return put.call(this, value, key)
      }
      const failure = await applySyntheticCore(core.db, context).then(() => null, error => error.code).finally(() => {
        IDBObjectStore.prototype.add = add
        IDBObjectStore.prototype.put = put
      })
      const restored = {
        consents: await first.toArray(), events: await events.count(),
        operation: await operations.get(operation.id), routine: await preferences.get(coreProfileId),
      }
      const retried = await applySyntheticCore(core.db, context)
      await verifyLocalCore(core.db, operation.id)
      return {
        failure, eventsWritten, restored, original: { consents: [previous], events: 0, operation, routine: originalRoutine },
        retried, count: await events.count(), routine: await preferences.get(coreProfileId),
      }
    } finally {
      core.close()
    }
  })
  expect(result).toMatchObject({
    failure: 'QUOTA_EXCEEDED', eventsWritten: 2, retried: 'applied', count: 2,
    routine: { metricsHidden: true, revision: 2 },
  })
  expect(result.restored).toEqual(result.original)
})
