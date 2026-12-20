// @vitest-environment node
import { IDBFactory, IDBKeyRange, IDBObjectStore } from 'fake-indexeddb'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createSyntheticAuthority, type SyntheticAuthority } from '../apps/fasting/src/data/authority/synthetic'
import { leaseDurationMs, renewalIntervalMs } from '../apps/fasting/src/data/authority/metadata'
import { canonicalInstant } from '../apps/fasting/src/data/schemas/operations/common'
import {
  createExclusion, deferred, definitions, domains, executionTarget, lockNames, migrateSyntheticTargets, openDatabase,
  originTime, preparedOperation, readAuthority, secondTarget, seedAuthority, supportedVersions, syntheticDefinitions, targetVersions,
} from './fixtures/authority'

let namespace: string
let indexedDB: IDBFactory
const storage = () => ({ indexedDB, IDBKeyRange })
const current = (target = executionTarget) => readAuthority(namespace, target, storage())
const at = (time: number) => canonicalInstant(new Date(time).toISOString())

beforeEach(() => { namespace = crypto.randomUUID(); indexedDB = new IDBFactory() })
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals() })

async function prepare(operations = [preparedOperation()]) {
  await seedAuthority(namespace, storage(), operations)
  await migrateSyntheticTargets(namespace, storage())
}

it('mantiene 1/2/2, requiere las tres bases y preserva claves, datos y estructura al avanzar 2/3/3', async () => {
  const labs = syntheticDefinitions(namespace)
  const manager = createSyntheticAuthority(namespace, storage())
  const call = vi.fn()
  await expect(manager.run(executionTarget, call)).rejects.toMatchObject({ code: 'SCHEMA_INCOMPATIBLE' })
  expect(await indexedDB.databases()).toHaveLength(0)
  await expect(migrateSyntheticTargets(namespace, storage())).rejects.toMatchObject({ code: 'SCHEMA_INCOMPATIBLE' })
  await seedAuthority(namespace, storage())
  await expect(manager.run(executionTarget, call)).rejects.toMatchObject({ code: 'SCHEMA_INCOMPATIBLE' })
  const markers = {
    health: { operationId: executionTarget.operationId, profileId: executionTarget.profileId, data: 'synthetic health' },
    kitchen: { operationId: executionTarget.operationId, profileId: executionTarget.profileId, data: 'synthetic kitchen' },
  }
  for (const domain of ['health', 'kitchen'] as const) {
    const old = await openDatabase(labs[domain], 2, storage())
    await old.db.table('operationStaging').add(markers[domain])
    old.close()
  }
  await migrateSyntheticTargets(namespace, storage())
  await migrateSyntheticTargets(namespace, storage())
  expect(await current()).toEqual(preparedOperation())
  expect(call).not.toHaveBeenCalled()
  expect(supportedVersions).toEqual({ core: 1, health: 2, kitchen: 2 })
  expect(Object.values(labs).map(def => Object.keys(def.versions.at(-1)!.stores).length)).toEqual([7, 8, 4])
  for (const domain of domains) {
    const lab = labs[domain]
    expect(lab.name).not.toBe(definitions[domain].name)
    expect(lab.versions[0].stores).not.toBe(definitions[domain].versions[0].stores)
    expect(lab.versions.at(-1)!.stores).not.toBe(definitions[domain].versions.at(-1)!.stores)
    await expect(openDatabase(lab, supportedVersions[domain], storage())).rejects.toMatchObject({ code: 'SCHEMA_INCOMPATIBLE' })
    if (domain === 'core') continue
    const opened = await openDatabase(lab, targetVersions[domain], storage())
    try {
      expect(await opened.db.table('operationStaging').get(executionTarget.operationId)).toEqual(markers[domain])
    } finally {
      opened.close()
    }
  }
})

it('rechaza versión desconocida antes de modificar dominios anteriores', async () => {
  await seedAuthority(namespace, storage())
  const name = syntheticDefinitions(namespace).kitchen.name
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.open(name, 40)
    request.onerror = () => reject(request.error)
    request.onsuccess = () => { request.result.close(); resolve() }
  })
  await expect(migrateSyntheticTargets(namespace, storage())).rejects.toMatchObject({ code: 'SCHEMA_INCOMPATIBLE' })
  const versions = new Map((await indexedDB.databases()).map(db => [db.name, db.version]))
  expect(domains.map(domain => versions.get(syntheticDefinitions(namespace)[domain].name))).toEqual([10, 20, 40])
})

it('serializa renovación y progreso sin rebase y libera owner/lease con fencing monotónico', async () => {
  await prepare()
  let now = originTime
  const manager = createSyntheticAuthority(namespace, { ...storage(), now: () => now })
  const snapshot = preparedOperation()
  await manager.run(executionTarget, async authority => {
    const acquired = await current()
    expect(acquired).toMatchObject({ ownerId: expect.any(String), fencingToken: 1, revision: 2,
      leaseExpiresAt: at(originTime + leaseDurationMs) })
    now += 10_000
    await Promise.all([
      manager.renew(authority, executionTarget),
      manager.progress(authority, executionTarget, { lastErrorCode: 'TRANSACTION_FAILED' }),
      manager.renew(authority, executionTarget),
    ])
    expect(await current()).toMatchObject({
      ownerId: acquired.ownerId, fencingToken: 1, revision: 5, lastErrorCode: 'TRANSACTION_FAILED',
      leaseExpiresAt: at(now + leaseDurationMs),
      coreStaging: snapshot.coreStaging, intent: snapshot.intent, steps: snapshot.steps,
    })
    expect(() => structuredClone(authority)).toThrow()
  })
  expect(await current()).toMatchObject({ ownerId: null, leaseExpiresAt: null, fencingToken: 1, revision: 6 })
  await createSyntheticAuthority(namespace, storage()).run(executionTarget, async () => {
    expect(await current()).toMatchObject({ ownerId: expect.any(String), fencingToken: 2, revision: 7 })
  })
  expect(await current()).toMatchObject({ ownerId: null, fencingToken: 2, revision: 8 })
})

it('drena metadatos admitidos antes de liberar y rechaza callbacks tardíos', async () => {
  await prepare()
  const manager = createSyntheticAuthority(namespace, storage())
  let issued!: SyntheticAuthority
  let ready!: Promise<void>
  await manager.run(executionTarget, authority => {
    issued = authority
    ready = Promise.all([
      manager.renew(authority, executionTarget),
      manager.progress(authority, executionTarget, { lastErrorCode: 'STORAGE_UNAVAILABLE' }),
    ]).then(() => {})
  })
  await ready
  const released = await current()
  expect(released).toMatchObject({ ownerId: null, revision: 5, lastErrorCode: 'STORAGE_UNAVAILABLE' })
  for (const call of [manager.renew(issued, executionTarget), manager.verify(issued, executionTarget)]) {
    await expect(call).rejects.toMatchObject({ code: 'CONFLICT' })
  }
  expect(await current()).toEqual(released)
})

it('rechaza autoridad fabricada, ajena u obsoleta antes de invocar un escritor sintético', async () => {
  await prepare()
  const manager = createSyntheticAuthority(namespace, storage())
  const other = createSyntheticAuthority(namespace, storage())
  const writer = vi.fn(async () => 'written')
  const forged = preparedOperation() as unknown as SyntheticAuthority
  let expired!: SyntheticAuthority
  await expect(manager.apply(forged, executionTarget, writer)).rejects.toMatchObject({ code: 'CONFLICT' })
  await manager.run(executionTarget, async authority => {
    expired = authority
    await expect(manager.apply(authority, secondTarget, writer)).rejects.toMatchObject({ code: 'CONFLICT' })
    await expect(other.apply(authority, executionTarget, writer)).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(writer).not.toHaveBeenCalled()
    const connection = await openDatabase(syntheticDefinitions(namespace).core, 2, storage())
    try {
      await expect(manager.apply(authority, executionTarget, async () => {
        const preferences = connection.db.table('preferences')
        await preferences.add({ profileId: executionTarget.profileId, revision: 1, marker: 'synthetic' })
        return writer()
      })).resolves.toBe('written')
      expect(await connection.db.table('preferences').get(executionTarget.profileId)).toMatchObject({ revision: 1 })
    } finally {
      connection.close()
    }
  })
  await expect(manager.apply(expired, executionTarget, writer)).rejects.toMatchObject({ code: 'CONFLICT' })
  expect(writer).toHaveBeenCalledTimes(1)
})

it('revalida propietario, token, revisión e intención persistidos antes de ejecutar', async () => {
  await prepare()
  const manager = createSyntheticAuthority(namespace, storage())
  const writer = vi.fn(async () => {})
  const other = await openDatabase(syntheticDefinitions(namespace).core, 2, storage())
  const operations = other.db.table('operations')
  try {
    for (const patch of [
      { ownerId: crypto.randomUUID() }, { fencingToken: 9 }, { revision: 12 },
      { lastErrorCode: 'STORAGE_UNAVAILABLE' }, { intent: { ...preparedOperation().intent, core: null } },
    ]) {
      await operations.put(preparedOperation())
      await expect(manager.run(executionTarget, async authority => {
        const acquired = await operations.get(executionTarget.operationId)
        await operations.put({ ...acquired, ...patch })
        await expect(manager.apply(authority, executionTarget, writer)).rejects.toHaveProperty('code')
      })).rejects.toHaveProperty('code')
      expect(await operations.get(executionTarget.operationId)).toMatchObject(patch)
    }
  } finally {
    other.close()
  }
  expect(writer).not.toHaveBeenCalled()
})

it('conserva el lock aunque venza el lease y permite perfiles independientes', async () => {
  await prepare([preparedOperation(), preparedOperation(secondTarget)])
  let now = originTime
  const manager = createSyntheticAuthority(namespace, { ...storage(), now: () => now })
  const other = createSyntheticAuthority(namespace, { ...storage(), now: () => now })
  const first = deferred()
  const release = deferred()
  const held = manager.run(executionTarget, async authority => {
    first.resolve()
    await release.promise
    await manager.verify(authority, executionTarget)
  })
  try {
    await first.promise
    now += leaseDurationMs + 1
    const cancel = new AbortController()
    const attempted = vi.fn()
    const waiting = other.run(executionTarget, attempted, cancel.signal)
    const rejected = expect(waiting).rejects.toMatchObject({ name: 'AbortError' })
    const lock = lockNames(namespace).profile(executionTarget.profileId)
    await vi.waitFor(async () => expect((await navigator.locks.query()).pending).toContainEqual(expect.objectContaining({ name: lock })))
    cancel.abort()
    await rejected
    expect(attempted).not.toHaveBeenCalled()
    await other.run(secondTarget, async () => expect(await current(secondTarget)).toMatchObject({ fencingToken: 1 }))
  } finally {
    release.resolve()
    await held
  }
  await other.run(executionTarget, async () => expect(await current()).toMatchObject({ fencingToken: 2 }))
})

it('conserva evidencia de autoridad previa aunque esté vencida y de otra operación conflictiva', async () => {
  const target = { ...executionTarget, operationId: secondTarget.operationId }
  const owned = preparedOperation(executionTarget, {
    ownerId: crypto.randomUUID(), leaseExpiresAt: '2026-01-01T00:00:00Z', fencingToken: 7, status: 'running',
  })
  await prepare([owned, preparedOperation(target)])
  const manager = createSyntheticAuthority(namespace, storage())
  const work = vi.fn()
  await expect(manager.run(executionTarget, work)).rejects.toMatchObject({ code: 'RECOVERY_REQUIRED' })
  await expect(manager.run(target, work)).rejects.toMatchObject({ code: 'CONFLICT' })
  expect(work).not.toHaveBeenCalled()
  expect(await current()).toEqual(owned)
  expect(await current(target)).toEqual(preparedOperation(target))
})

it('revalida evidencia local antes de conceder el lock de ejecución', async () => {
  await prepare()
  const health = await openDatabase(syntheticDefinitions(namespace).health, 3, storage())
  try {
    await health.db.table('operationReceipts').add({ operationId: executionTarget.operationId, profileId: executionTarget.profileId })
    await expect(createSyntheticAuthority(namespace, storage()).run(executionTarget, vi.fn()))
      .rejects.toMatchObject({ code: 'RECOVERY_REQUIRED' })
    expect(await current()).toEqual(preparedOperation())
  } finally {
    health.close()
  }
})

it.each(['renovación', 'liberación'])('suspende escrituras y conserva evidencia si falla %s', async stage => {
  await prepare()
  const manager = createSyntheticAuthority(namespace, storage())
  let write: ReturnType<typeof vi.spyOn> | undefined
  const writer = vi.fn(async () => {})
  try {
    await expect(manager.run(executionTarget, async authority => {
      write = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => {
        throw new DOMException('private quota detail', 'QuotaExceededError')
      })
      if (stage === 'renovación') {
        await expect(manager.renew(authority, executionTarget)).rejects.toMatchObject({ code: 'QUOTA_EXCEEDED' })
        await expect(manager.apply(authority, executionTarget, writer)).rejects.toMatchObject({ code: 'CONFLICT' })
      }
    })).rejects.toMatchObject({ code: 'QUOTA_EXCEEDED', message: expect.not.stringContaining('private quota detail') })
  } finally {
    write?.mockRestore()
  }
  expect(await current()).toMatchObject({ ownerId: expect.any(String), fencingToken: 1, revision: 2 })
  expect(writer).not.toHaveBeenCalled()
})

it('renueva por temporizador a los 10 s y cancela renovaciones después de liberar', async () => {
  await prepare()
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] })
  vi.setSystemTime(originTime)
  const manager = createSyntheticAuthority(namespace, storage())
  await manager.run(executionTarget, async authority => {
    await vi.advanceTimersByTimeAsync(renewalIntervalMs)
    await manager.verify(authority, executionTarget)
    expect(await current()).toMatchObject({
      fencingToken: 1, revision: 3, leaseExpiresAt: at(originTime + 40_000),
    })
  })
  const released = await current()
  expect(released).toMatchObject({ ownerId: null, revision: 4 })
  await vi.advanceTimersByTimeAsync(2 * renewalIntervalMs)
  expect(await current()).toEqual(released)
})

it('ordena los locks, rechaza recursión y mantiene la exclusión hasta finalizar el callback', async () => {
  const requests: string[] = []
  const native = navigator.locks
  const observed = {
    request<T>(name: string, options: LockOptions, callback: (lock: Lock | null) => T) {
      requests.push(name)
      return native.request(name, options, callback)
    },
  } as LockManager
  const exclusion = createExclusion(namespace, observed)
  const competing = createExclusion(namespace)
  const names = lockNames(namespace)
  const signal = new AbortController()
  const entered = deferred()
  const finish = deferred()
  const work = exclusion.consents(executionTarget.profileId, ['sync.kitchen', 'sync.health'],
    { profile: true, mode: 'exclusive', signal: signal.signal }, async () => {
      expect(requests).toEqual([
        names.infrastructure, names.profile(executionTarget.profileId),
        names.consent(executionTarget.profileId, 'sync.health'), names.consent(executionTarget.profileId, 'sync.kitchen'),
      ])
      await expect(exclusion.profile(secondTarget.profileId, 'exclusive', () => {})).rejects.toMatchObject({ code: 'CONFLICT' })
      entered.resolve()
      await finish.promise
      throw new Error('fixture exception')
    })
  const failure = work.then(() => null, error => error)
  try {
    await Promise.race([entered.promise, failure.then(error => { throw error })])
    signal.abort()
    const migration = competing.migration(() => 'migrated')
    await vi.waitFor(async () => expect((await navigator.locks.query()).pending).toContainEqual(expect.objectContaining({ name: names.infrastructure })))
    finish.resolve()
    expect(await failure).toMatchObject({ message: 'fixture exception' })
    expect(await migration).toBe('migrated')
  } finally {
    finish.resolve()
  }
})

it('deniega si faltan Web Locks, incluso cuando el esquema a migrar es conocido', async () => {
  await seedAuthority(namespace, storage())
  vi.stubGlobal('navigator', {})
  await expect(migrateSyntheticTargets(namespace, storage())).rejects.toMatchObject({ code: 'STORAGE_UNAVAILABLE' })
  await expect(createSyntheticAuthority(namespace, storage()).run(executionTarget, vi.fn()))
    .rejects.toMatchObject({ code: 'STORAGE_UNAVAILABLE' })
  expect((await indexedDB.databases()).map(db => db.version).sort()).toEqual([10, 20, 20])
})

it('espera un efecto en curso antes de liberar el lock y no admite otro efecto sobre la misma capacidad', async () => {
  await prepare()
  const manager = createSyntheticAuthority(namespace, storage())
  const another = createSyntheticAuthority(namespace, storage())
  const started = deferred()
  const closing = deferred()
  const finish = deferred()
  const secondWork = vi.fn(async () => {})
  let effect!: Promise<void>
  const first = manager.run(executionTarget, async authority => {
    effect = manager.apply(authority, executionTarget, async () => {
      started.resolve()
      await finish.promise
    })
    await started.promise
    await expect(manager.apply(authority, executionTarget, secondWork)).rejects.toMatchObject({ code: 'CONFLICT' })
    closing.resolve()
  })
  try {
    await Promise.race([closing.promise, first])
    const contender = another.run(executionTarget, secondWork)
    const name = lockNames(namespace).profile(executionTarget.profileId)
    await vi.waitFor(async () => expect((await navigator.locks.query()).pending).toContainEqual(expect.objectContaining({ name })))
    expect(secondWork).not.toHaveBeenCalled()
    expect(await current()).toMatchObject({ ownerId: expect.any(String), fencingToken: 1 })
    finish.resolve()
    await Promise.all([first, effect, contender])
  } finally {
    finish.resolve()
  }
  expect(secondWork).toHaveBeenCalledOnce()
  expect(await current()).toMatchObject({ ownerId: null, fencingToken: 2 })
})

it('invalida la capacidad ante versionchange después de la adquisición', async () => {
  await prepare()
  const manager = createSyntheticAuthority(namespace, storage())
  const writer = vi.fn(async () => {})
  const coreName = syntheticDefinitions(namespace).core.name
  await expect(manager.run(executionTarget, async authority => {
    const changed = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(coreName, 30)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    changed.close()
    await expect(manager.apply(authority, executionTarget, writer)).rejects.toMatchObject({ code: 'SCHEMA_INCOMPATIBLE' })
  })).rejects.toMatchObject({ code: 'SCHEMA_INCOMPATIBLE' })
  expect(writer).not.toHaveBeenCalled()
  expect((await indexedDB.databases()).find(db => db.name === coreName)?.version).toBe(30)
})
