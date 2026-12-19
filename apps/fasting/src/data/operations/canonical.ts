import { DomainError } from '../errors/domain-error'

function invalid(): never {
  throw new DomainError('VALIDATION_ERROR')
}

function quote(value: string) {
  if (/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(value)) invalid()
  return JSON.stringify(value)
}

function jsonProperty(object: object, key: string) {
  const descriptor = Object.getOwnPropertyDescriptor(object, key)
  if (!descriptor?.enumerable || !('value' in descriptor)) invalid()
  return descriptor.value as unknown
}

export function canonicalJson(value: unknown): string {
  const ancestors = new Set<object>()
  function encode(input: unknown): string {
    if (input === null) return 'null'
    if (typeof input === 'string') return quote(input)
    if (typeof input === 'boolean' || (typeof input === 'number' && Number.isFinite(input))) {
      return JSON.stringify(input)
    }
    if (typeof input !== 'object' || ancestors.has(input)) return invalid()
    const prototype = Object.getPrototypeOf(input)
    const keys = Reflect.ownKeys(input)
    ancestors.add(input)
    try {
      if (Array.isArray(input)) {
        if (prototype !== Array.prototype || keys.length !== input.length + 1) return invalid()
        const elements: string[] = []
        for (let index = 0; index < input.length; index++) {
          elements.push(encode(jsonProperty(input, String(index))))
        }
        return '[' + elements.join(',') + ']'
      }
      if (prototype !== Object.prototype && prototype !== null) return invalid()
      const names = keys.map(key => typeof key === 'string' ? key : invalid()).sort()
      return '{' + names.map(key => quote(key) + ':' + encode(jsonProperty(input, key))).join(',') + '}'
    } finally {
      ancestors.delete(input)
    }
  }
  try {
    return encode(value)
  } catch {
    return invalid()
  }
}

export async function sha256(text: string): Promise<string> {
  const subtle = globalThis.crypto?.subtle
  if (globalThis.isSecureContext === false || !subtle || typeof subtle.digest !== 'function') {
    throw new DomainError('STORAGE_UNAVAILABLE')
  }
  try {
    const digest = await subtle.digest('SHA-256', new TextEncoder().encode(text))
    return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
  } catch {
    throw new DomainError('TRANSACTION_FAILED')
  }
}
