import { DomainError, type ErrorCode } from './domain-error'

const storageCodes: ReadonlyMap<string, ErrorCode> = new Map([
  ['ConstraintError', 'CONFLICT'],
  ['QuotaExceededError', 'QUOTA_EXCEEDED'],
  ['VersionError', 'SCHEMA_INCOMPATIBLE'],
  ['SchemaError', 'SCHEMA_INCOMPATIBLE'],
  ['MissingAPIError', 'STORAGE_UNAVAILABLE'],
  ['DatabaseClosedError', 'STORAGE_UNAVAILABLE'],
  ['SecurityError', 'STORAGE_UNAVAILABLE'],
  ['InvalidStateError', 'STORAGE_UNAVAILABLE'],
])

export function storageError(error: unknown, fallback: ErrorCode): DomainError {
  if (error instanceof DomainError) return error
  const name = error && typeof error === 'object' && 'name' in error ? error.name : null
  return new DomainError(typeof name === 'string' ? storageCodes.get(name) ?? fallback : fallback)
}
