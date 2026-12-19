// @vitest-environment node
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { consentKeySchema } from '../apps/fasting/src/data/schemas'
import { consentStagingChangeSchema } from '../apps/fasting/src/data/schemas/operations/consent-staging'
import { coreStagingSchema } from '../apps/fasting/src/data/schemas/operations/staging'
import { verifyEvidence } from '../apps/fasting/src/data/operations/verification'
import { definitions, openCore, openDatabase } from './fixtures/migrations'
import { applySyntheticCore, coreFixture, coreProfileId, coreRoutine, verifyLocalCore } from './fixtures/core-application'
import { consentChange, consentFixture, consentOccurredAt, consentPolicy, consentRecord, consentUpdatedAt, operationSchema } from './fixtures/consent-application'

let indexedDB: IDBFactory
const options = () => ({ indexedDB, IDBKeyRange })
beforeEach(() => { indexedDB = new IDBFactory() })
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals() })

async function openSynthetic() {
  const core = await openDatabase(definitions.core, 1, options())
  const operations = core.db.table('operations')
  return {
    ...core,
    consents: core.db.table('consents'),
    events: core.db.table('consentEvents'),
    operations,
    apply: async (scenario: ReturnType<typeof consentFixture>) => {
      await operations.add(scenario.operation)
      return applySyntheticCore(core.db, scenario.context)
    },
  }
}

const key = 'sync.health'
const initial = consentRecord(key)
const accepted = consentRecord(key, { enabled: true })
const secondPolicy = 'synthetic-policy-2'

it('conserva el SHA-256 del staging de rutina generado en main antes de ampliar el contrato', async () => {
  const core = await openSynthetic()
  const { operation, context } = coreFixture()
  try {
    await core.operations.add(operation)
    await applySyntheticCore(core.db, context)
    const committed = operationSchema.parse(await core.operations.get(operation.id))
    expect(committed.coreReceipt?.stagingHash).toBe(
      'abe0162a2aee91e02e308d1eb677f53a12b009b06c6003afd942a009bb4bbccf',
    )
    await verifyLocalCore(core.db, operation.id)
  } finally {
    core.close()
  }
})

it('valida las formas semánticas, las precondiciones de ausencia y la identidad compuesta', () => {
  const initialize = consentChange({ intent: 'initialize', key, event: 0 })
  const grant = consentChange({ intent: 'grant', key, event: 1 })
  const renew = consentChange({ intent: 'renew', key, event: 2, previous: accepted, policyVersion: secondPolicy })
  const revoke = consentChange({ intent: 'revoke', key, event: 3, previous: initial })
  const revokedAbsent = consentChange({ intent: 'revoke', key, event: 4 })
  for (const change of [initialize, grant, renew, revoke, revokedAbsent]) {
    expect(consentStagingChangeSchema.parse(change)).toEqual(change)
  }
  expect(grant).toMatchObject({
    action: 'create', previousValue: null, previousPolicyVersion: null, expectedRevision: null, policyAccepted: true,
    occurredAt: consentOccurredAt, record: { updatedAt: consentUpdatedAt },
  })
  const invalid = [
    { ...initialize, eventId: grant.eventId }, { ...initialize, occurredAt: consentOccurredAt },
    { ...initialize, policyAccepted: true }, { ...grant, policyAccepted: undefined }, { ...grant, previousValue: false },
    { ...grant, previousPolicyVersion: consentPolicy }, { ...grant, eventId: null }, { ...grant, occurredAt: null },
    { ...grant, occurredAt: '2026-12-18' }, { ...grant, entityId: { ...grant.entityId, consentKey: 'backup.health' } },
    { ...grant, record: { ...grant.record, enabled: false } }, { ...grant, record: { ...grant.record, revision: 2 } },
    { ...grant, policyVersion: ' ' }, { ...renew, policyAccepted: false }, { ...renew, previousValue: false },
    { ...renew, previousPolicyVersion: secondPolicy }, { ...revoke, previousPolicyVersion: secondPolicy },
    { ...revoke, expectedRevision: null }, { ...revokedAbsent, policyAccepted: true },
  ]
  for (const change of invalid) expect(consentStagingChangeSchema.safeParse(change).success).toBe(false)
  const stage = consentFixture(1, grant).operation.coreStaging!
  const another = consentChange({ intent: 'grant', key: 'backup.health', event: 1 })
  expect(coreStagingSchema.safeParse({ ...stage, payload: [grant, another] }).success).toBe(false)
  expect(coreStagingSchema.safeParse({ ...stage, payload: [grant, revokedAbsent] }).success).toBe(false)
})

it('inicializa las diez claves desactivadas sin eventos y mantiene las rutas públicas existentes', async () => {
  const core = await openSynthetic()
  const repos = await openCore(options())
  const changes = consentKeySchema.options.map(key => consentChange({ intent: 'initialize', key, event: 0 }))
  try {
    const { operation, context } = consentFixture(1, ...changes)
    const stage = operation.coreStaging!
    const { createdAt, ...input } = stage
    const pending = await repos.operations.create({
      id: operation.id, profileId: operation.profileId, type: operation.type, intent: operation.intent,
    })
    // @ts-expect-error Public preparation still excludes consent, even when the payload is valid.
    await expect(repos.operationStaging.prepare(pending.revision, input)).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
    expect(await repos.operations.get(operation.id)).toEqual(pending)
    await core.operations.put(operation)
    expect(await applySyntheticCore(core.db, context)).toBe('applied')
    expect(await core.consents.count()).toBe(10)
    expect(await core.events.count()).toBe(0)
    const committed = operationSchema.parse(await core.operations.get(operation.id))
    expect(committed.coreReceipt?.effects.map(effect => effect.entityType)).toEqual(Array(10).fill('consent'))
    const current = await repos.consents.get(coreProfileId, key)
    expect(current).toMatchObject({ enabled: false, revision: 1 })
    const unchanged = await repos.consents.change(coreProfileId, key, current.revision, false, current.policyVersion)
    expect(unchanged).toEqual(current)
    expect(await core.events.count()).toBe(0)
    const other = await core.consents.get([coreProfileId, 'backup.health'])
    const grant = consentChange({ intent: 'grant', key, previous: current, event: 1 })
    expect(await core.apply(consentFixture(2, grant))).toBe('applied')
    expect(await core.consents.get([coreProfileId, 'backup.health'])).toEqual(other)
  } finally {
    repos.close()
    core.close()
  }
})

it('registra grant directo, renew y revoke con contenidos exactos y fechas preparadas', async () => {
  const core = await openSynthetic()
  try {
    const grant = consentChange({ intent: 'grant', key, event: 1 })
    const renew = consentChange({ intent: 'renew', key, event: 2, previous: grant.record, policyVersion: secondPolicy })
    const revoke = consentChange({ intent: 'revoke', key, event: 3, previous: renew.record, policyVersion: secondPolicy })
    for (const [index, change] of [grant, renew, revoke].entries()) {
      const scenario = consentFixture(index + 1, change)
      expect(await core.apply(scenario)).toBe('applied')
      expect(await core.consents.get([coreProfileId, key])).toEqual(change.record)
      expect(await core.events.get(change.eventId)).toEqual({
        id: change.eventId, profileId: coreProfileId, consentKey: key, occurredAt: consentOccurredAt,
        policyVersion: change.policyVersion, previousValue: change.previousValue ?? false, newValue: change.newValue,
      })
      const committed = operationSchema.parse(await core.operations.get(scenario.operation.id))
      expect(committed.coreReceipt?.effects).toEqual([
        { entityType: 'consent', entityId: change.entityId, action: change.action,
          previousRevision: change.expectedRevision, resultingRevision: change.record.revision },
        { entityType: 'consent_event', entityId: change.eventId, action: 'create', previousRevision: null, resultingRevision: 1 },
      ])
    }
    expect(await core.events.count()).toBe(3)
  } finally {
    core.close()
  }
})

it.each([false, true])('la revocación barre el grant anterior con registro existente=%s', async exists => {
  const core = await openSynthetic()
  const previous = exists ? initial : undefined
  const oldGrant = consentFixture(1, consentChange({ intent: 'grant', key, previous, event: 1 }))
  const revoke = consentChange({ intent: 'revoke', key, previous, event: 2 })
  const scenario = consentFixture(2, revoke)
  try {
    if (previous) await core.consents.add(previous)
    await core.operations.add(oldGrant.operation)
    expect(await core.apply(scenario)).toBe('applied')
    const revoked = operationSchema.parse(await core.operations.get(scenario.operation.id))
    await expect(applySyntheticCore(core.db, oldGrant.context)).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(await core.operations.get(oldGrant.operation.id)).toEqual(oldGrant.operation)
    expect(await applySyntheticCore(core.db, { ...scenario.context, operation: revoked })).toBe('already_applied')
    expect(await core.operations.get(scenario.operation.id)).toEqual(revoked)
    expect(await core.events.count()).toBe(1)
    expect(await core.events.get(revoke.eventId)).toMatchObject({ previousValue: false, newValue: false })
    expect(await core.consents.get([coreProfileId, key])).toEqual(revoke.record)
    const newAcceptance = consentChange({ intent: 'grant', key, previous: revoke.record, event: 3 })
    expect(await core.apply(consentFixture(3, newAcceptance))).toBe('applied')
    expect(await core.consents.get([coreProfileId, key])).toEqual(newAcceptance.record)
    await expect(verifyLocalCore(core.db, scenario.operation.id)).rejects.toMatchObject({ code: 'RECOVERY_REQUIRED' })
    await expect(applySyntheticCore(core.db, { ...scenario.context, operation: revoked }))
      .rejects.toMatchObject({ code: 'RECOVERY_REQUIRED' })
    expect(await core.events.count()).toBe(2)
    expect(await core.consents.get([coreProfileId, key])).toEqual(newAcceptance.record)
  } finally {
    core.close()
  }
})

it('rechaza precondiciones incompatibles y conserva registros y eventos existentes', async () => {
  const core = await openSynthetic()
  const grant = consentChange({ intent: 'grant', key, previous: initial, event: 1 })
  const { operation, context } = consentFixture(1, grant)
  try {
    await core.operations.add(operation)
    await expect(applySyntheticCore(core.db, context)).rejects.toMatchObject({ code: 'NOT_FOUND' })
    for (const patch of [{ enabled: true }, { revision: 2 }, { policyVersion: secondPolicy }, { createdAt: consentUpdatedAt }]) {
      const conflicting = { ...initial, ...patch }
      await core.consents.put(conflicting)
      await expect(applySyntheticCore(core.db, context)).rejects.toMatchObject({
        code: 'createdAt' in patch ? 'VALIDATION_ERROR' : 'CONFLICT',
      })
      expect(await core.consents.get([coreProfileId, key])).toEqual(conflicting)
    }
    const corrupt = { ...initial, updatedAt: 'synthetic-secret' }
    await core.consents.put(corrupt)
    const result = await applySyntheticCore(core.db, context).catch(error => error)
    expect(result).toMatchObject({ code: 'VALIDATION_ERROR', message: expect.not.stringContaining('synthetic-secret') })
    expect(await core.consents.get([coreProfileId, key])).toEqual(corrupt)
    await core.consents.put(initial)
    const collision = {
      id: grant.eventId, profileId: coreProfileId, consentKey: key,
      previousValue: false, newValue: true, policyVersion: consentPolicy, occurredAt: consentOccurredAt,
    }
    await core.events.add(collision)
    for (const event of [collision, { ...collision, consentKey: 'backup.health' }]) {
      await core.events.put(event)
      await expect(applySyntheticCore(core.db, context)).rejects.toMatchObject({ code: 'RECOVERY_REQUIRED' })
      expect(await core.events.get(grant.eventId)).toEqual(event)
    }
    expect(await core.consents.get([coreProfileId, key])).toEqual(initial)
    expect(await core.operations.get(operation.id)).toEqual(operation)
  } finally {
    core.close()
  }
})

it.each(['consents', 'consentEvents', 'operations'])('revierte rutina, dos consentimientos y metadatos al fallar %s', async table => {
  const core = await openSynthetic()
  const baseline = { ...coreRoutine, revision: 1, usualMealCount: null, metricsHidden: true }
  const routine = coreFixture('update').operation.coreStaging!.payload[0]
  const revoke = consentChange({ intent: 'revoke', key, previous: initial, event: 1 })
  const grant = consentChange({ intent: 'grant', key: 'backup.health', event: 2 })
  const { operation, context } = consentFixture(1, routine, revoke, grant)
  const prototype: IDBObjectStore = Object.getPrototypeOf(core.db.backendDB().transaction('consents').objectStore('consents'))
  const add = prototype.add
  const put = prototype.put
  const writes: string[] = []
  try {
    await core.db.table('preferences').add(baseline)
    await core.consents.add(initial)
    await core.operations.add(operation)
    const insert = vi.spyOn(prototype, 'add').mockImplementation(function (this: IDBObjectStore, ...args) {
      writes.push('add:' + this.name)
      if (this.name === table) throw new DOMException('Synthetic storage failure', 'UnknownError')
      return add.apply(this, args)
    })
    const update = vi.spyOn(prototype, 'put').mockImplementation(function (this: IDBObjectStore, ...args) {
      writes.push('put:' + this.name)
      if (this.name === table) throw new DOMException('Synthetic quota failure', 'QuotaExceededError')
      return put.apply(this, args)
    })
    await expect(applySyntheticCore(core.db, context)).rejects.toMatchObject({
      code: table === 'consentEvents' ? 'TRANSACTION_FAILED' : 'QUOTA_EXCEEDED',
      message: expect.not.stringContaining('Synthetic'),
    })
    expect(writes.indexOf('put:consents')).toBeGreaterThan(writes.indexOf('put:preferences'))
    if (table === 'operations') expect(writes.filter(write => write === 'add:consentEvents')).toHaveLength(2)
    expect(await core.db.table('preferences').get(coreProfileId)).toEqual(baseline)
    expect(await core.consents.toArray()).toEqual([initial])
    expect(await core.events.count()).toBe(0)
    expect(await core.operations.get(operation.id)).toEqual(operation)
    insert.mockRestore()
    update.mockRestore()
    expect(await applySyntheticCore(core.db, context)).toBe('applied')
    expect(await core.db.table('preferences').get(coreProfileId)).toMatchObject({ metricsHidden: true, revision: 2 })
    expect(await core.events.count()).toBe(2)
  } finally {
    core.close()
  }
})

it('V1 y V2 verifican el conjunto exacto de efectos y V3 detecta eventos con contenido contradictorio', async () => {
  const core = await openSynthetic()
  const change = consentChange({ intent: 'grant', key, event: 1 })
  const scenario = consentFixture(1, change)
  try {
    await core.apply(scenario)
    const row = operationSchema.parse(await core.operations.get(scenario.operation.id))
    const stage = row.coreStaging!
    const receipt = row.coreReceipt!
    const primary = receipt.effects.find(effect => effect.entityType === 'consent')!
    const event = receipt.effects.find(effect => effect.entityType === 'consent_event')!
    expect(operationSchema.safeParse(row).success).toBe(true)
    await verifyEvidence(row, stage, { ...receipt, effects: [event, primary] })
    const extra = { ...event, entityId: consentChange({ intent: 'grant', key, event: 2 }).eventId }
    for (const effects of [[primary], [primary, event, extra], [primary, extra], [primary, primary]]) {
      const forged = { ...receipt, effects }
      expect(operationSchema.safeParse({ ...row, coreReceipt: forged }).success).toBe(false)
      await expect(verifyEvidence(row, stage, forged)).rejects.toMatchObject({ code: 'RECOVERY_REQUIRED' })
    }
    await expect(verifyEvidence(row, stage, { ...receipt, stagingHash: '0'.repeat(64) }))
      .rejects.toMatchObject({ code: 'RECOVERY_REQUIRED' })
    for (const patch of [
      { coreStaging: { ...stage, payload: [{ ...change, policyAccepted: false }] } },
      { coreReceipt: { ...receipt, effects: [...receipt.effects, event] } },
    ]) {
      const corrupt = { ...row, ...patch }
      await core.operations.put(corrupt)
      await expect(verifyLocalCore(core.db, row.id)).rejects.toMatchObject({ code: 'RECOVERY_REQUIRED' })
      expect(await core.operations.get(row.id)).toEqual(corrupt)
    }
    await core.operations.put(row)
    const original = await core.events.get(change.eventId)
    const eventPatches = [
      { consentKey: 'backup.health' }, { profileId: scenario.operation.id }, { previousValue: true },
      { newValue: false }, { policyVersion: secondPolicy }, { occurredAt: consentUpdatedAt }, { unexpected: true },
    ]
    for (const patch of eventPatches) {
      const corrupt = { ...original, ...patch }
      await core.events.put(corrupt)
      await expect(verifyLocalCore(core.db, row.id)).rejects.toMatchObject({ code: 'RECOVERY_REQUIRED' })
      expect(await core.events.get(change.eventId)).toEqual(corrupt)
    }
    await core.events.delete(change.eventId)
    await expect(verifyLocalCore(core.db, row.id)).rejects.toMatchObject({ code: 'RECOVERY_REQUIRED' })
    expect(await core.operations.get(row.id)).toEqual(row)
    expect(await core.consents.get([coreProfileId, key])).toEqual(change.record)
  } finally {
    core.close()
  }
})

it('serializa dos revocaciones preparadas contra la misma revisión', async () => {
  const core = await openSynthetic()
  const other = await openSynthetic()
  const first = consentFixture(1, consentChange({ intent: 'revoke', key, previous: initial, event: 1 }))
  const second = consentFixture(2, consentChange({ intent: 'revoke', key, previous: initial, event: 2 }))
  try {
    await core.consents.add(initial)
    await core.operations.bulkAdd([first.operation, second.operation])
    const results = await Promise.all([
      applySyntheticCore(core.db, first.context),
      applySyntheticCore(other.db, second.context),
    ].map(result => result.catch(error => error.code)))
    expect(results.sort()).toEqual(['CONFLICT', 'applied'])
    expect(await core.consents.get([coreProfileId, key])).toMatchObject({ enabled: false, revision: 2 })
    expect(await other.events.count()).toBe(1)
    const operations = (await core.operations.toArray()).map(operation => operationSchema.parse(operation))
    expect(operations.filter(operation => operation.coreReceipt !== null)).toHaveLength(1)
  } finally {
    other.close()
    core.close()
  }
})

it('preserva los efectos si falla la lectura V3 posterior al commit y verifica al reabrir', async () => {
  const core = await openSynthetic()
  const scenario = consentFixture(1, consentChange({ intent: 'revoke', key, event: 1 }))
  const prototype: IDBObjectStore = Object.getPrototypeOf(core.db.backendDB().transaction('consentEvents').objectStore('consentEvents'))
  const get = prototype.get
  try {
    const read = vi.spyOn(prototype, 'get').mockImplementation(function (this: IDBObjectStore, key) {
      if (this.name === 'consentEvents' && this.transaction.mode === 'readonly') {
        throw new DOMException('Synthetic verification failure', 'UnknownError')
      }
      return get.call(this, key)
    })
    await expect(core.apply(scenario)).rejects.toMatchObject({ code: 'RECOVERY_REQUIRED' })
    read.mockRestore()
  } finally {
    core.close()
  }
  const reopened = await openSynthetic()
  try {
    const operation = operationSchema.parse(await reopened.operations.get(scenario.operation.id))
    await verifyLocalCore(reopened.db, operation.id)
    expect(await applySyntheticCore(reopened.db, { ...scenario.context, operation })).toBe('already_applied')
    expect(await reopened.operations.get(operation.id)).toEqual(operation)
    expect(await reopened.events.count()).toBe(1)
    expect(await reopened.consents.get([coreProfileId, key])).toMatchObject({ enabled: false, revision: 1 })
  } finally {
    reopened.close()
  }
})
