import { expect, test as base, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { resolve } from 'node:path'
import { browserBundle, firstMigrations, firstRepositories, historicalBundle } from './fixtures/compatibility-lab/bundles'
import { startPwaLab } from './fixtures/compatibility-lab/pwa-server'

declare global {
  interface Window {
    RitmoLab: typeof import('./fixtures/compatibility-lab/browser')
    HistoricalRitmo: Pick<typeof import('./fixtures/compatibility-lab/browser'), 'openCore' | 'openHealth' | 'openKitchen'>
    labWrite: () => Promise<string>
  }
}

const origin = 'https://ritmo-compatibility.test'
const baseline = [1, 2, 2]
const experimental = [2, 3, 3]
const oldNativeVersions = [10, 20, 20]
const newNativeVersions = [20, 30, 30]
let labScript: string
const historicalScripts = new Map<string, string>()

const test = base.extend<{ run: string; labPage: Page }>({
  run: async ({}, use) => { await use(randomUUID()) },
  labPage: async ({ page, context }, use) => {
    await context.route(origin + '/', route => route.fulfill({
      contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><script src="/lab.js"></script>',
    }))
    await context.route(origin + '/lab.js', route => route.fulfill({ contentType: 'text/javascript', body: labScript }))
    await context.route(origin + '/legacy/*', route => route.fulfill({
      contentType: 'text/javascript', body: historicalScripts.get(new URL(route.request().url()).pathname.split('/').at(-1)!)!,
    }))
    await page.goto(origin)
    await use(page)
  },
})

test.beforeAll(async () => {
  labScript = await browserBundle(resolve(import.meta.dirname, 'fixtures/compatibility-lab/browser.ts'), 'RitmoLab')
})

test('LAB-01 · una conexión que no cierra bloquea el upgrade y el intento tardío aborta', async ({ labPage, run }) => {
  const result = await labPage.evaluate(async run => {
    const lab = window.RitmoLab
    await lab.seedEvidence(run)
    const before = await lab.snapshot(run, [1, 2, 2])
    const definitions = lab.labDefinitions(run)
    const experiments = []
    for (const domain of lab.domains) {
      const holder = await lab.requestResult(indexedDB.open(definitions[domain].name))
      let notice: number | null = null
      holder.onversionchange = event => { notice = event.newVersion }
      const migration = lab.observeMigration(factory => lab.migrateDatabase(definitions[domain], lab.target[domain], factory))
      try {
        const rejection = await lab.outcome(migration.result)
        experiments.push({ domain, rejection, notice, compatible: await lab.compatible(run), events: migration.events })
      } finally {
        holder.close()
      }
      await migration.terminal
    }
    return { experiments, before, after: await lab.snapshot(run, [1, 2, 2]), versions: await lab.versions(run) }
  }, run)
  expect(result.experiments).toEqual(['core', 'health', 'kitchen'].map((domain, index) => ({
    domain, rejection: 'DATABASE_BLOCKED', notice: newNativeVersions[index], compatible: false,
    events: ['blocked', 'upgrade', 'abort', 'AbortError'],
  })))
  expect(result.versions).toEqual(oldNativeVersions)
  expect(result.after).toEqual(result.before)
})

test('LAB-02 · las tres conexiones de Ritmo cierran con versionchange y conservan los registros', async ({ labPage, run }) => {
  const result = await labPage.evaluate(async run => {
    const lab = window.RitmoLab
    await lab.seedEvidence(run)
    const before = await lab.snapshot(run, [1, 2, 2])
    const events: unknown[] = []
    const options = {
      indexedDB: lab.labFactory(run, indexedDB, (domain, _, request) => request.addEventListener('success', () => {
        request.result.addEventListener('versionchange', event => events.push([domain, event.oldVersion, event.newVersion]))
      })),
    }
    const connections = [await lab.openCore(options), await lab.openHealth(options), await lab.openKitchen(options)]
    try {
      const result = await lab.withLabLock(run, navigator.locks, () => lab.migrateMissing(run))
      return { result, events, before, after: await lab.snapshot(run, [2, 3, 3]) }
    } finally {
      connections.forEach(connection => connection.close())
    }
  }, run)
  expect(result.result).toBe('compatible')
  expect(result.events).toEqual([
    ['core', 10, 20], ['health', 20, 30], ['kitchen', 20, 30],
  ])
  expect(result.after).toEqual(result.before)
})

test('LAB-03 · rechaza reapertura antigua explícita y una versión desconocida', async ({ labPage, run }) => {
  const result = await labPage.evaluate(async ({ run, baseline }) => {
    const lab = window.RitmoLab
    await lab.seedBasic(run)
    await lab.migrateMissing(run)
    const defs = lab.labDefinitions(run)
    const old = await Promise.all(lab.domains.map((domain, index) => lab.outcome(
      lab.requestResult(indexedDB.open(defs[domain].name, baseline[index] * 10)).then(db => db.close()),
    )))
    const beforeUnknown = await lab.versions(run)
    const unknown = await lab.requestResult(indexedDB.open(defs.core.name, 40))
    unknown.close()
    return {
      old, beforeUnknown, unknown: await lab.versions(run), compatible: await lab.compatible(run),
      resume: await lab.migrateMissing(run),
      pinned: await lab.outcome(lab.openDatabase(defs.core, 2).then(connection => connection.close())),
      migration: await lab.outcome(lab.migrateDatabase(defs.core, 2)),
    }
  }, { run, baseline })
  expect(result).toEqual({
    old: ['VersionError', 'VersionError', 'VersionError'], beforeUnknown: newNativeVersions, unknown: [40, 30, 30],
    compatible: false, resume: 'SCHEMA_INCOMPATIBLE', pinned: 'SCHEMA_INCOMPATIBLE', migration: 'SCHEMA_INCOMPATIBLE',
  })
})

test('LAB-04 · una conexión anterior cerrada no puede iniciar escrituras tras la migración', async ({ labPage, run }) => {
  const result = await labPage.evaluate(async run => {
    const lab = window.RitmoLab
    await lab.seedEvidence(run)
    const before = await lab.snapshot(run, [1, 2, 2])
    const definitions = lab.labDefinitions(run)
    const old = await Promise.all(lab.domains.map(async domain => {
      const db = await lab.requestResult(indexedDB.open(definitions[domain].name))
      db.onversionchange = () => db.close()
      return db
    }))
    try {
      await lab.migrateMissing(run)
      const errors = old.map((db, index) => {
        const domain = lab.domains[index]
        const table = ['preferences', 'profiles', 'dietaryPreferences'][index]
        const record = before[domain][table][0] as object
        try {
          db.transaction(table, 'readwrite').objectStore(table).put({ ...record, revision: 2 })
          return 'accepted'
        } catch (error) {
          return lab.errorCode(error)
        }
      })
      return { errors, before, after: await lab.snapshot(run, [2, 3, 3]) }
    } finally {
      old.forEach(db => db.close())
    }
  }, run)
  expect(result.errors).toEqual(['InvalidStateError', 'InvalidStateError', 'InvalidStateError'])
  expect(result.after).toEqual(result.before)
})

for (const completed of [1, 2]) {
  const id = completed === 1 ? 'LAB-05' : 'LAB-06'
  test(`${id} · abandona el documento tras migrar ${completed} base(s) y retoma hacia adelante`, async ({ labPage, context, run }) => {
    const first = await labPage.evaluate(async ({ run, completed }) => {
      const lab = window.RitmoLab
      await lab.seedEvidence(run)
      const before = await lab.snapshot(run, [1, 2, 2])
      await lab.withLabLock(run, navigator.locks, async () => {
        const definitions = lab.labDefinitions(run)
        for (const domain of lab.domains.slice(0, completed)) await lab.migrateDatabase(definitions[domain], lab.target[domain])
      })
      return { before, versions: await lab.versions(run), compatible: await lab.compatible(run) }
    }, { run, completed })
    expect(first.versions).toEqual(completed === 1 ? [20, 20, 20] : [20, 30, 20])
    expect(first.compatible).toBe(false)
    await labPage.close()
    const next = await context.newPage()
    await next.goto(origin)
    const recovered = await next.evaluate(async run => {
      const lab = window.RitmoLab
      const before = await lab.compatible(run)
      const result = await lab.withLabLock(run, navigator.locks, () => lab.migrateMissing(run))
      return { before, result, versions: await lab.versions(run), records: await lab.snapshot(run, [2, 3, 3]) }
    }, run)
    expect(recovered).toEqual({ before: false, result: 'compatible', versions: newNativeVersions, records: first.before })
  })
}

test('LAB-07 · dos documentos serializan migraciones mediante un Web Lock exclusivo', async ({ labPage, context, run }) => {
  await labPage.evaluate(run => window.RitmoLab.seedBasic(run), run)
  const other = await context.newPage()
  await other.goto(origin)
  const first = labPage.evaluate(async run => {
    const lab = window.RitmoLab
    return lab.withLabLock(run, navigator.locks, async () => {
      const before = await lab.versions(run)
      await new Promise<void>(resolve => {
        document.addEventListener('continue-lab-migration', () => resolve(), { once: true })
        document.documentElement.dataset.labLocked = 'true'
      })
      return { before, result: await lab.migrateMissing(run) }
    })
  }, run)
  await expect(labPage.locator('html')).toHaveAttribute('data-lab-locked', 'true')
  const second = other.evaluate(async run => {
    const lab = window.RitmoLab
    return lab.withLabLock(run, navigator.locks, async () =>
      ({ before: await lab.versions(run), result: await lab.migrateMissing(run) }))
  }, run)
  try {
    await expect.poll(() => other.evaluate(async () => {
      const { held, pending } = await navigator.locks.query()
      return [held?.filter(lock => lock.mode === 'exclusive').length, pending?.filter(lock => lock.mode === 'exclusive').length]
    })).toEqual([1, 1])
  } finally {
    await labPage.evaluate(() => document.dispatchEvent(new Event('continue-lab-migration')))
  }
  expect(await first).toEqual({ before: oldNativeVersions, result: 'compatible' })
  expect(await second).toEqual({ before: newNativeVersions, result: 'compatible' })
})

test('LAB-08 · los repositorios reales actuales e históricos escriben antes y quedan excluidos después', async ({ labPage, run }) => {
  test.setTimeout(60_000)
  for (const revision of [firstRepositories, firstMigrations]) {
    historicalScripts.set(revision, await historicalBundle(revision))
  }
  for (const revision of ['current', firstRepositories, firstMigrations]) {
    if (revision !== 'current') await labPage.addScriptTag({ url: `${origin}/legacy/${revision}` })
    const result = await labPage.evaluate(async ({ run, revision }) => {
      const lab = window.RitmoLab
      const client = revision === 'current' ? lab : window.HistoricalRitmo
      const prefix = `${run}-${revision.slice(0, 7)}`
      const attempts: Record<string, (number | null)[]> = { core: [], health: [], kitchen: [] }
      const options = {
        indexedDB: lab.labFactory(prefix, indexedDB, (domain, version) => { attempts[domain].push(version ?? null) }),
      }
      const [core, health, kitchen] = await Promise.all([
        client.openCore(options), client.openHealth(options), client.openKitchen(options),
      ])
      try {
        const profileId = lab.migrationRecords.profile.id
        const { revision: _r1, createdAt: _c1, updatedAt: _u1, ...profile } = lab.migrationRecords.profile
        const { revision: _r2, createdAt: _c2, updatedAt: _u2, ...dietary } = lab.migrationRecords.dietary
        await core.appearance.create({ profileId, theme: 'dark', motion: 'auto', transparency: 'auto' })
        await health.profiles.create(profile)
        await kitchen.dietaryPreferences.create(dietary)
        const before = await lab.snapshot(prefix, revision === 'current' ? [1, 2, 2] : [1, 1, 1])
        const definitions = lab.labDefinitions(prefix)
        for (const domain of lab.domains) await lab.migrateDatabase(definitions[domain], lab.target[domain])

        const obsolete = await Promise.all([
          lab.outcome(core.appearance.update(profileId, 1, { theme: 'light' })),
          lab.outcome(health.profiles.update(profileId, 1, { displayName: 'Obsoleto' })),
          lab.outcome(kitchen.dietaryPreferences.update(profileId, 1, { maxPreparationMinutes: 20 })),
        ])
        const reopen = await Promise.all([
          lab.outcome(client.openCore(options).then(connection => connection.close())),
          lab.outcome(client.openHealth(options).then(connection => connection.close())),
          lab.outcome(client.openKitchen(options).then(connection => connection.close())),
        ])
        const after = await lab.snapshot(prefix, [2, 3, 3])
        const differences = Object.entries(before).flatMap(([domain, tables]) =>
          Object.entries(tables).filter(([table, rows]) =>
            JSON.stringify(after[domain as keyof typeof after][table]) !== JSON.stringify(rows)))
        return { obsolete, reopen, attempts, differences, compatible: await lab.compatible(prefix) }
      } finally {
        core.close()
        health.close()
        kitchen.close()
      }
    }, { run, revision })
    const previousLocalVersion = revision === 'current' ? 20 : 10
    expect(result, revision).toEqual({
      obsolete: Array(3).fill('SCHEMA_INCOMPATIBLE'), reopen: Array(3).fill('SCHEMA_INCOMPATIBLE'),
      attempts: { core: [10, 10], health: [previousLocalVersion, previousLocalVersion], kitchen: [previousLocalVersion, previousLocalVersion] },
      differences: [], compatible: true,
    })
  }
})

test('LAB-09 · preserva los 19 stores, registros, borradores, staging y comprobantes', async ({ labPage, run }) => {
  const data = await labPage.evaluate(async ({ run, baseline, experimental }) => {
    const lab = window.RitmoLab
    await lab.seedEvidence(run)
    const before = await lab.snapshot(run, baseline)
    await lab.withLabLock(run, navigator.locks, () => lab.migrateMissing(run))
    return { before, after: await lab.snapshot(run, experimental), compatible: await lab.compatible(run) }
  }, { run, baseline, experimental })
  expect(data.compatible).toBe(true)
  expect(data.after).toEqual(data.before)
  expect(Object.values(data.after).map(tables => Object.keys(tables).length)).toEqual([7, 8, 4])
  for (const domain of ['health', 'kitchen'] as const) {
    for (const table of ['drafts', 'operationStaging', 'operationReceipts']) expect(data.after[domain][table]).toHaveLength(1)
  }
  expect(data.after.core.operations[0]).toMatchObject({ coreStaging: expect.any(Object), coreReceipt: expect.any(Object) })
})

test('LAB-10 · un open nativo sin versión accede al esquema actual en el origen sintético', async ({ labPage, run }) => {
  const results = await labPage.evaluate(async run => {
    const lab = window.RitmoLab
    await lab.seedEvidence(run)
    await lab.migrateMissing(run)
    const defs = lab.labDefinitions(run)
    return Promise.all(lab.domains.map(async domain => {
      const request = indexedDB.open(defs[domain].name)
      let upgraded = false
      request.onupgradeneeded = () => { upgraded = true }
      const db = await lab.requestResult(request)
      try {
        const table = { core: 'operations', health: 'operationReceipts', kitchen: 'operationReceipts' }[domain]
        // Control de plataforma: puede abrir readwrite, pero la prueba solo lee.
        const tx = db.transaction(table, 'readwrite')
        const records = await lab.requestResult(tx.objectStore(table).count())
        return { version: db.version, records, upgraded, mode: tx.mode }
      } finally {
        db.close()
      }
    }))
  }, run)
  expect(results).toEqual(newNativeVersions.map(version => ({ version, records: 1, upgraded: false, mode: 'readwrite' })))
})

test('LAB-11 · Workbox espera al cliente antiguo y la barrera excluye su escritura sin recargarlo', async ({ context, run }) => {
  test.setTimeout(60_000)
  const pwa = await startPwaLab(labScript)
  try {
    const old = await context.newPage()
    await old.goto(pwa.url)
    await old.evaluate(async () => { await navigator.serviceWorker.ready })
    await old.reload()
    await old.waitForFunction(() => Boolean(navigator.serviceWorker.controller))
    await old.addScriptTag({ url: pwa.url + '/lab.js' })
    const startedAt = await old.evaluate(async run => {
      const lab = window.RitmoLab
      await lab.seedEvidence(run)
      const core = await lab.openCore({ indexedDB: lab.labFactory(run) })
      const profileId = lab.migrationRecords.profile.id
      window.labWrite = () => lab.outcome(core.appearance.update(profileId, 1, { theme: 'light' }))
      return performance.timeOrigin
    }, run)

    pwa.publishB()
    await old.evaluate(async () => { await (await navigator.serviceWorker.ready).update() })
    await expect.poll(() => old.evaluate(async () => (await navigator.serviceWorker.getRegistration())?.waiting?.state))
      .toBe('installed')
    const nextWorker = context.serviceWorkers().at(-1)!

    const migrator = await context.newPage()
    await migrator.goto(pwa.url)
    await migrator.addScriptTag({ url: pwa.url + '/lab.js' })
    expect(await migrator.evaluate(run =>
      window.RitmoLab.withLabLock(run, navigator.locks, () => window.RitmoLab.migrateMissing(run)), run)).toBe('compatible')
    await migrator.close()
    expect(await old.evaluate(async () => ({
      startedAt: performance.timeOrigin,
      waiting: (await navigator.serviceWorker.getRegistration())?.waiting?.state,
      obsolete: await window.labWrite(),
    }))).toEqual({ startedAt, waiting: 'installed', obsolete: 'SCHEMA_INCOMPATIBLE' })
    await old.close()

    await expect.poll(() => nextWorker.evaluate(() => {
      const scope = globalThis as unknown as { registration: ServiceWorkerRegistration }
      return scope.registration.active?.state === 'activated' && !scope.registration.waiting
    })).toBe(true)
    const updated = await context.newPage()
    await updated.goto(pwa.url)
    await updated.addScriptTag({ url: pwa.url + '/lab.js' })
    expect(await updated.evaluate(async run => {
      const lab = window.RitmoLab
      const records = await lab.snapshot(run, [2, 3, 3])
      return { controlled: !!navigator.serviceWorker.controller, versions: await lab.versions(run), appearance: records.core.appearance }
    }, run)).toEqual({ controlled: true, versions: newNativeVersions, appearance: [expect.objectContaining({ theme: 'dark', revision: 1 })] })
  } finally {
    pwa.close()
  }
})

test('LAB-12 · sin Web Locks el experimento deniega y deja las versiones intactas', async ({ labPage, run }) => {
  const result = await labPage.evaluate(async run => {
    const lab = window.RitmoLab
    await lab.seedBasic(run)
    Object.defineProperty(navigator, 'locks', { value: undefined, configurable: true })
    try {
      const result = await lab.withLabLock(run, navigator.locks, () => lab.migrateMissing(run))
      return { result, versions: await lab.versions(run), compatible: await lab.compatible(run) }
    } finally {
      Reflect.deleteProperty(navigator, 'locks')
    }
  }, run)
  expect(result).toEqual({ result: 'LOCKS_UNAVAILABLE', versions: oldNativeVersions, compatible: false })
})
