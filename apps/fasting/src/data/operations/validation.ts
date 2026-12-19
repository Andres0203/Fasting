import { z } from 'zod'
import { DomainError } from '../errors/domain-error'
import { storageError } from '../errors/storage-error'
import { revisionSchema, validate } from '../schemas/primitives'
import { canonicalJson } from './canonical'

const versionSchema = z.object({ schemaVersion: revisionSchema })

export function readVersioned<T>(schema: z.ZodType<T>, value: unknown): T {
  if (value === undefined) throw new DomainError('NOT_FOUND')
  canonicalJson(value)
  if (validate(versionSchema, value).schemaVersion !== 1) throw new DomainError('SCHEMA_INCOMPATIBLE')
  return validate(schema, value)
}

export function storageBoundary(check: () => void) {
  return async function run<T>(operation: () => Promise<T>): Promise<T> {
    try {
      check()
      return await operation()
    } catch (error) {
      throw storageError(error, 'TRANSACTION_FAILED')
    }
  }
}
