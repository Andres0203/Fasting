// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest'
import { canonicalJson, sha256 } from '../apps/fasting/src/data/operations/canonical'
import { readVersioned } from '../apps/fasting/src/data/operations/validation'
import { healthStagingSchema } from '../apps/fasting/src/data/schemas/operations/staging'
import { migrationRecords } from './fixtures/migrations'

afterEach(() => vi.unstubAllGlobals())

it('produce los números, el escape y el orden UTF-16 de RFC 8785', () => {
  const value = { z: ['é', '\u000f', '\n', null], numbers: [333333333.33333329, 1e30, 4.50, 2e-3, 1e-27, -0], b: { y: 1, x: 2 } }
  expect(canonicalJson(value)).toBe('{"b":{"x":2,"y":1},"numbers":[333333333.3333333,1e+30,4.5,0.002,1e-27,0],"z":["é","\\u000f","\\n",null]}')
  expect(canonicalJson({ '\ufb33': 1, '😀': 2, '€': 3, 'ö': 4, '\u0080': 5, '1': 6, '\r': 7 }))
    .toBe('{"\\r":7,"1":6,"\u0080":5,"ö":4,"€":3,"😀":2,"דּ":1}')
  expect(canonicalJson({ b: 2, a: [1, 0] })).toBe(canonicalJson({ a: [1, 0], b: 2 }))
  expect(canonicalJson([0, 1])).not.toBe(canonicalJson([1, 0]))
  expect(canonicalJson('e\u0301')).not.toBe(canonicalJson('é'))
  expect(canonicalJson(' a ')).not.toBe(canonicalJson('a'))
})

it('rechaza valores no JSON antes de normalizar, sin invocar getters ni convertir instancias', () => {
  const cycle: unknown[] = []
  cycle.push(cycle)
  const getter = vi.fn(() => 1)
  const accessor = Object.defineProperty({}, 'test', { enumerable: true, get: getter })
  const hidden = Object.defineProperty({}, 'secret', { value: 1 })
  class Synthetic { value = 1 }
  for (const value of [
    undefined, NaN, Infinity, -Infinity, 1n, () => 1, Symbol(), cycle, new Array(1),
    new Date(), new Map(), new Set(), new Synthetic(), '\ud800', { '\udfff': 1 },
    { value: undefined }, { [Symbol('synthetic')]: 1 }, accessor, hidden, Object.assign([], { extra: 1 }),
  ]) expect(() => canonicalJson(value)).toThrow(expect.objectContaining({ code: 'VALIDATION_ERROR' }))
  expect(getter).not.toHaveBeenCalled()
  const shared = { a: 1 }
  expect(canonicalJson([shared, shared])).toBe('[{"a":1},{"a":1}]')
})

it('normaliza instantes sin perder precisión, verifica el vector SHA-256 y liga los campos del staging', async () => {
  const { profile } = migrationRecords
  const raw = {
    operationId: '33333333-3333-4333-8333-333333333333', profileId: profile.id, operationType: 'profile_update',
    domain: 'health', schemaVersion: 1,
    payload: [{ entityType: 'profile', entityId: profile.id, action: 'create', expectedRevision: null, record: profile }],
    sourceDrafts: [], createdAt: '2026-12-18T12:00:00.1000000Z',
  }
  const fingerprint = async (input: unknown) => sha256(canonicalJson(readVersioned(healthStagingSchema, input)))
  const digest = await fingerprint(raw)
  expect(await sha256('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
  expect(await fingerprint({ ...raw, createdAt: '2026-12-18T12:00:00.1Z' })).toBe(digest)
  expect(await fingerprint({ ...raw, createdAt: '2026-12-18T12:00:00.1000001Z' })).not.toBe(digest)
  expect(await fingerprint({ ...raw, operationId: profile.id })).not.toBe(digest)
  expect(await fingerprint({ ...raw, payload: [{ ...raw.payload[0], record: { ...profile, displayName: 'Sintetico' } }] }))
    .not.toBe(digest)
  for (const change of [{ profileId: 'different' }, { domain: 'kitchen' }]) {
    expect(await sha256(canonicalJson({ ...raw, ...change }))).not.toBe(await sha256(canonicalJson(raw)))
  }
  await expect(fingerprint({ ...raw, schemaVersion: 2 })).rejects.toMatchObject({ code: 'SCHEMA_INCOMPATIBLE' })
  await expect(fingerprint({ ...raw, payload: [{ ...raw.payload[0], record: { ...profile, displayName: undefined } }] }))
    .rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
})

it('rechaza Web Crypto ausente o inseguro y sanea un fallo del proveedor', async () => {
  const original = globalThis.crypto
  vi.stubGlobal('crypto', undefined)
  await expect(sha256('abc')).rejects.toMatchObject({ code: 'STORAGE_UNAVAILABLE' })
  vi.stubGlobal('crypto', original)
  vi.stubGlobal('isSecureContext', false)
  await expect(sha256('abc')).rejects.toMatchObject({ code: 'STORAGE_UNAVAILABLE' })
  vi.stubGlobal('isSecureContext', true)
  vi.stubGlobal('crypto', { subtle: { digest: vi.fn().mockRejectedValue(new Error('synthetic secret')) } })
  await expect(sha256('abc')).rejects.toMatchObject({ code: 'TRANSACTION_FAILED', message: expect.not.stringContaining('synthetic secret') })
})
