import { expect, test as base, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { resolve } from 'node:path'
import { browserBundle } from './fixtures/compatibility-lab/bundles'

declare global {
  interface Window {
    RitmoAuthority: typeof import('./fixtures/authority')
    releaseSyntheticHolder: () => void
    syntheticMigrationTerminal: Promise<string[]>
  }
}

const origin = 'https://ritmo-authority.test'
let script: string
const test = base.extend<{ namespace: string; realm: Page }>({
  namespace: async ({}, use) => { await use(randomUUID()) },
  realm: async ({ page, context }, use) => {
    await context.route(origin + '/', route => route.fulfill({
      contentType: 'text/html', body: '<!doctype html><meta charset="utf-8"><script src="/authority.js"></script>',
    }))
    await context.route(origin + '/authority.js', route => route.fulfill({ contentType: 'text/javascript', body: script }))
    await page.goto(origin)
    await use(page)
  },
})

test.beforeAll(async () => {
  script = await browserBundle(resolve(import.meta.dirname, 'fixtures/authority.ts'), 'RitmoAuthority')
})

test('4D-A avanza parcialmente con un cliente antiguo, espera el aborto terminal y conserva las filas', async ({ realm, context, namespace }) => {
  const holder = await context.newPage()
  await holder.goto(origin)
  await holder.evaluate(async namespace => {
    const lib = window.RitmoAuthority
    await lib.seedAuthority(namespace)
    const name = lib.syntheticDefinitions(namespace).health.name
    await new Promise<void>((done, reject) => {
      const request = indexedDB.open(name, 20)
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        window.releaseSyntheticHolder = () => request.result.close()
        done()
      }
    })
  }, namespace)
  try {
    const blocked = await realm.evaluate(async namespace => {
      const lib = window.RitmoAuthority
      const name = lib.syntheticDefinitions(namespace).health.name
      const events: string[] = []
      let finish!: () => void
      window.syntheticMigrationTerminal = new Promise<string[]>(resolve => { finish = () => resolve(events) })
      const factory = {
        open(db: string, version?: number) {
          const request = indexedDB.open(db, version)
          if (db === name && version === 30) {
            request.addEventListener('blocked', () => events.push('blocked'))
            request.addEventListener('upgradeneeded', () => events.push('upgrade'))
            request.addEventListener('error', () => { events.push(request.error!.name); finish() })
            request.addEventListener('success', () => { events.push('success'); finish() })
          }
          return request
        },
        databases: () => indexedDB.databases(),
      } as IDBFactory
      return lib.migrateSyntheticTargets(namespace, { indexedDB: factory }).then(() => 'ok', error => error.code)
    }, namespace)
    expect(blocked).toBe('DATABASE_BLOCKED')
  } finally {
    await holder.evaluate(() => window.releaseSyntheticHolder())
  }
  expect(await realm.evaluate(() => window.syntheticMigrationTerminal)).toEqual(['blocked', 'upgrade', 'AbortError'])

  const resumed = await realm.evaluate(async namespace => {
    const lib = window.RitmoAuthority
    const names = lib.syntheticDefinitions(namespace)
    const versions = async () => {
      const entries = await indexedDB.databases()
      return lib.domains.map(domain => entries.find(entry => entry.name === names[domain].name)?.version)
    }
    const partial = await versions()
    const unopened = await lib.createSyntheticAuthority(namespace).run(lib.executionTarget, () => 'granted')
      .then(value => value, error => error.code)
    await lib.migrateSyntheticTargets(namespace)
    const current = await lib.readAuthority(namespace)
    const old = await lib.openDatabase(names.health, 2).then(
      connection => { connection.close(); return 'opened' }, error => error.code,
    )
    return { partial, unopened, ready: await versions(), current, original: lib.preparedOperation(), old,
      production: (await indexedDB.databases()).filter(db => ['ritmo-core', 'ritmo-health', 'ritmo-kitchen'].includes(db.name!)),
    }
  }, namespace)
  expect(resumed).toMatchObject({ partial: [20, 20, 20], unopened: 'SCHEMA_INCOMPATIBLE',
    ready: [20, 30, 30], old: 'SCHEMA_INCOMPATIBLE', production: [] })
  expect(resumed.current).toEqual(resumed.original)
})

test('4D-A dos pestañas serializan el mismo perfil, mantienen otro perfil libre y avanzan el token', async ({ realm, context, namespace }) => {
  const other = await context.newPage()
  await other.goto(origin)
  await realm.evaluate(async namespace => {
    const lib = window.RitmoAuthority
    await lib.seedAuthority(namespace, {}, [lib.preparedOperation(), lib.preparedOperation(lib.secondTarget)])
    await lib.migrateSyntheticTargets(namespace)
  }, namespace)
  const first = realm.evaluate(async namespace => {
    const lib = window.RitmoAuthority
    let now = lib.originTime
    const manager = lib.createSyntheticAuthority(namespace, { now: () => now })
    return manager.run(lib.executionTarget, async authority => {
      const issued = await lib.readAuthority(namespace)
      now += 60_000
      await new Promise<void>(resolve => {
        document.addEventListener('release-authority', () => resolve(), { once: true })
        document.documentElement.dataset.authority = 'held'
      })
      await manager.verify(authority, lib.executionTarget)
      await Promise.all([
        manager.renew(authority, lib.executionTarget),
        manager.progress(authority, lib.executionTarget, { lastErrorCode: 'TRANSACTION_FAILED' }),
      ])
      return { owner: issued.ownerId, token: issued.fencingToken, revision: (await lib.readAuthority(namespace)).revision }
    })
  }, namespace)
  await expect(realm.locator('html')).toHaveAttribute('data-authority', 'held')
  const second = other.evaluate(async namespace => {
    const lib = window.RitmoAuthority
    const manager = lib.createSyntheticAuthority(namespace)
    return manager.run(lib.executionTarget, async () => {
      const row = await lib.readAuthority(namespace)
      return { owner: row.ownerId, token: row.fencingToken, revision: row.revision, error: row.lastErrorCode }
    })
  }, namespace)
  try {
    await expect.poll(() => other.evaluate(async namespace => {
      const lib = window.RitmoAuthority
      const name = lib.lockNames(namespace).profile(lib.executionTarget.profileId)
      const query = await navigator.locks.query()
      return [query.held?.filter(lock => lock.name === name).length, query.pending?.filter(lock => lock.name === name).length]
    }, namespace)).toEqual([1, 1])
    expect(await other.evaluate(async namespace => {
      const lib = window.RitmoAuthority
      return lib.createSyntheticAuthority(namespace).run(lib.secondTarget, async () =>
        (await lib.readAuthority(namespace, lib.secondTarget)).fencingToken)
    }, namespace)).toBe(1)
  } finally {
    await realm.evaluate(() => document.dispatchEvent(new Event('release-authority')))
  }
  const firstResult = await first
  const secondResult = await second
  expect(firstResult).toMatchObject({ owner: expect.any(String), token: 1, revision: 4 })
  expect(secondResult).toMatchObject({ owner: expect.any(String), token: 2, revision: 6, error: 'TRANSACTION_FAILED' })
  expect(secondResult.owner).not.toBe(firstResult.owner)
  const persisted = await other.evaluate(namespace => window.RitmoAuthority.readAuthority(namespace), namespace)
  expect(persisted).toMatchObject({ revision: 7, fencingToken: 2, ownerId: null, leaseExpiresAt: null })
})

test('4D-A comparte lectura, cancela la espera exclusiva y libera todas las capas al terminar', async ({ realm, context, namespace }) => {
  const other = await context.newPage()
  await other.goto(origin)
  const shared = realm.evaluate(async namespace => {
    const lib = window.RitmoAuthority
    return lib.createExclusion(namespace).profile(lib.executionTarget.profileId, 'shared', async () => {
      await new Promise<void>(resolve => {
        document.addEventListener('release-shared', () => resolve(), { once: true })
        document.documentElement.dataset.authority = 'shared'
      })
      return 'released'
    })
  }, namespace)
  await expect(realm.locator('html')).toHaveAttribute('data-authority', 'shared')
  try {
    expect(await other.evaluate(namespace => {
      const lib = window.RitmoAuthority
      return lib.createExclusion(namespace).profile(lib.executionTarget.profileId, 'shared', () => 'shared')
    }, namespace)).toBe('shared')
    const waiting = other.evaluate(namespace => {
      const lib = window.RitmoAuthority
      const cancel = new AbortController()
      document.addEventListener('cancel-exclusive', () => cancel.abort(), { once: true })
      return lib.createExclusion(namespace).profile(lib.executionTarget.profileId, 'exclusive', () => 'granted', cancel.signal)
        .then(value => value, error => error.name)
    }, namespace)
    await expect.poll(() => other.evaluate(async namespace => {
      const lib = window.RitmoAuthority
      const name = lib.lockNames(namespace).profile(lib.executionTarget.profileId)
      return (await navigator.locks.query()).pending?.some(lock => lock.name === name && lock.mode === 'exclusive')
    }, namespace)).toBe(true)
    await other.evaluate(() => document.dispatchEvent(new Event('cancel-exclusive')))
    expect(await waiting).toBe('AbortError')
  } finally {
    await realm.evaluate(() => document.dispatchEvent(new Event('release-shared')))
  }
  expect(await shared).toBe('released')
  expect(await other.evaluate(namespace => window.RitmoAuthority.createExclusion(namespace).migration(() => 'exclusive'), namespace))
    .toBe('exclusive')
})
