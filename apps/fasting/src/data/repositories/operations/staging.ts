import type Dexie from 'dexie'
import { z } from 'zod'
import { DomainError } from '../../errors/domain-error'
import { canonicalJson } from '../../operations/canonical'
import { readVersioned, storageBoundary } from '../../operations/validation'
import { matchesStaging, type Staging } from '../../operations/verification'
import { operationSchema, type Operation } from '../../schemas/operations/operation'
import { corePreparationStagingSchema } from '../../schemas/operations/staging'
import { nextRevision, revisionSchema, uuidSchema, validate } from '../../schemas/primitives'
import type { StorageOptions } from '../../databases/local'

type Prepare<S> = Omit<S, 'createdAt'>

function prepareCandidate<S extends Staging>(schema: z.ZodType<S>, input: Prepare<S>, now: string) {
  canonicalJson(input)
  if (!input || Object.hasOwn(input, 'createdAt')) throw new DomainError('VALIDATION_ERROR')
  return readVersioned(schema, { ...input, createdAt: now })
}

function requirePreparation(operation: Operation, candidate: Staging) {
  if (!matchesStaging(operation, candidate)) throw new DomainError('VALIDATION_ERROR')
}

function samePreparation(existing: Staging, candidate: Staging) {
  if (canonicalJson(existing) !== canonicalJson({ ...candidate, createdAt: existing.createdAt })) {
    throw new DomainError('CONFLICT')
  }
}

export function localStagingRepository<S extends Staging>(
  db: Dexie, options: StorageOptions, check: () => void, schema: z.ZodType<S>,
) {
  const table = db.table<unknown, string>('operationStaging')
  const run = storageBoundary(check)
  const decode = (row: unknown) => readVersioned(schema, row)
  const get = async (id: string) => decode(await table.get(validate(uuidSchema, id)))
  return {
    get: (id: string) => run(() => get(id)),
    listByProfile: (profileId: string) => run(async () =>
      (await table.where('profileId').equals(validate(uuidSchema, profileId)).toArray()).map(decode)),
    prepare: (operation: Operation, input: Prepare<S>) => run(async () => {
      const plan = readVersioned(operationSchema, operation)
      const candidate = prepareCandidate(schema, input, (options.now?.() ?? new Date()).toISOString())
      requirePreparation(plan, candidate)
      return db.transaction('rw', table, async () => {
        const raw = await table.get(candidate.operationId)
        if (raw !== undefined) {
          const existing = decode(raw)
          samePreparation(existing, candidate)
          return existing
        }
        if (plan.status !== 'pending') throw new DomainError('CONFLICT')
        await table.add(candidate)
        return candidate
      })
    }),
    verify: (operation: Operation) => run(async () => {
      const plan = readVersioned(operationSchema, operation)
      const staging = await get(plan.id)
      if (!matchesStaging(plan, staging)) throw new DomainError('RECOVERY_REQUIRED')
    }),
  }
}

export function coreStagingRepository(db: Dexie, options: StorageOptions, check: () => void) {
  const table = db.table<unknown, string>('operations')
  const run = storageBoundary(check)
  const decode = (row: unknown) => readVersioned(operationSchema, row)
  const getPlan = async (id: string) => decode(await table.get(validate(uuidSchema, id)))
  function staged(operation: Operation) {
    if (!operation.coreStaging) throw new DomainError('NOT_FOUND')
    return operation.coreStaging
  }
  return {
    get: (id: string) => run(async () => staged(await getPlan(id))),
    listByProfile: (profileId: string) => run(async () => {
      const id = validate(uuidSchema, profileId)
      const operations = await table.filter(row => row !== null && typeof row === 'object' && 'profileId' in row && row.profileId === id).toArray()
      return operations.map(decode).flatMap(row => row.coreStaging ? [row.coreStaging] : [])
    }),
    prepare: (expectedRevision: number, input: Prepare<z.infer<typeof corePreparationStagingSchema>>) => run(async () => {
      validate(revisionSchema, expectedRevision)
      const at = (options.now?.() ?? new Date()).toISOString()
      // Consent staging can be read by Core but its preparation remains synthetic.
      const candidate = prepareCandidate(corePreparationStagingSchema, input, at)
      return db.transaction('rw', table, async () => {
        const operation = await getPlan(candidate.operationId)
        requirePreparation(operation, candidate)
        if (operation.coreStaging) {
          samePreparation(operation.coreStaging, candidate)
          return readVersioned(corePreparationStagingSchema, operation.coreStaging)
        }
        const revision = nextRevision(expectedRevision, operation.revision)
        if (operation.status !== 'pending' || operation.steps.core !== 'pending') throw new DomainError('CONFLICT')
        await table.put(decode({
          ...operation, coreStaging: candidate, steps: { ...operation.steps, core: 'prepared' }, revision, updatedAt: at,
        }))
        return candidate
      })
    }),
    verify: (id: string) => run(async () => {
      const operation = await getPlan(id)
      if (!matchesStaging(operation, staged(operation))) throw new DomainError('RECOVERY_REQUIRED')
    }),
  }
}
