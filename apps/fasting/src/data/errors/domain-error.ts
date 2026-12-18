export const errorCodes = [
  'VALIDATION_ERROR', 'NOT_FOUND', 'CONFLICT', 'STORAGE_UNAVAILABLE', 'QUOTA_EXCEEDED',
  'SCHEMA_INCOMPATIBLE', 'DATABASE_BLOCKED', 'TRANSACTION_FAILED', 'RECOVERY_REQUIRED',
  'CONSENT_REQUIRED',
] as const

export type ErrorCode = (typeof errorCodes)[number]

const messages: Record<ErrorCode, string> = {
  VALIDATION_ERROR: 'El registro no cumple el contrato.',
  NOT_FOUND: 'No se encontró el registro.',
  CONFLICT: 'La revisión ya no está vigente.',
  STORAGE_UNAVAILABLE: 'El almacenamiento no está disponible.',
  QUOTA_EXCEEDED: 'Se excedió la cuota de almacenamiento.',
  SCHEMA_INCOMPATIBLE: 'La versión del esquema no es compatible.',
  DATABASE_BLOCKED: 'La base de datos está bloqueada.',
  TRANSACTION_FAILED: 'No se completó la transacción.',
  RECOVERY_REQUIRED: 'La operación requiere recuperación.',
  CONSENT_REQUIRED: 'La operación requiere consentimiento.',
}

export class DomainError extends Error {
  constructor(readonly code: ErrorCode) {
    super(messages[code])
    this.name = 'DomainError'
  }
}
