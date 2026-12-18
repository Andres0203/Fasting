import { z } from 'zod'
import { DomainError } from '../errors/domain-error'

export const uuidSchema = z.uuid({ version: 'v4' })
export const civilDateSchema = z.iso.date()
export const utcInstantSchema = z.iso.datetime().refine((value) => Number.isFinite(Date.parse(value)))
export const localTimeSchema = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/)
export const timezoneSchema = z.string().refine((value) => {
  // Intl also accepts numeric offsets on some engines. Stored values must be IANA names.
  if (!/^[A-Za-z][\w+-]*(?:\/[\w+-]+)*$/.test(value)) return false
  try {
    new Intl.DateTimeFormat('en', { timeZone: value })
    return true
  } catch {
    return false
  }
})

export const positiveNumberSchema = z.number().positive()
export const nonnegativeIntegerSchema = z.int().nonnegative()
export const positiveIntegerSchema = z.int().positive()
export const revisionSchema = positiveIntegerSchema
export const declaredListSchema = z.array(z.string().max(120)).nullable()

export const editableMetadata = {
  createdAt: utcInstantSchema,
  updatedAt: utcInstantSchema,
  revision: revisionSchema,
}

export function validate<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input)
  if (!result.success) throw new DomainError('VALIDATION_ERROR')
  return result.data
}

// Pure check only. Future writes must compare within the same transaction as the write.
export function nextRevision(expected: unknown, current: unknown): number {
  const checkedExpected = validate(revisionSchema, expected)
  const checkedCurrent = validate(revisionSchema, current)
  if (checkedCurrent !== checkedExpected) throw new DomainError('CONFLICT')
  return validate(revisionSchema, checkedCurrent + 1)
}
