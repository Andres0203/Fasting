import { backupSchema, encryptedBackupSchema, type Backup } from '../../data/schemas/backup'
import { openFastingPreview } from '../fasting/preview'
import { openJournalPreview } from '../journal/preview'
import { openKitchenPreview } from '../kitchen/preview'
import { openLifePreview } from '../life/preview'
import { openProfilePreview } from '../profile/preview'
import { ensureOwnerId, ownerId, setOwnerId } from './owner'
import { emptyCount } from './records'

export class BackupError extends Error {
  constructor(readonly reason: 'format' | 'password' | 'wrong_password' | 'too_large') { super(reason) }
}

const maxBytes = 20_000_000
const iterations = 600_000

const toBase64 = (bytes: Uint8Array) => {
  let binary = ''
  for (let index = 0; index < bytes.length; index += 0x8000) binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000))
  return btoa(binary)
}
const fromBase64 = (value: string) => Uint8Array.from(atob(value), char => char.charCodeAt(0))

async function deriveKey(password: string, salt: Uint8Array<ArrayBuffer>) {
  const material = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, material,
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

async function stores() {
  const opened: { close(): void }[] = []
  const close = () => { for (const store of opened) store.close() }
  const keep = <T extends { close(): void }>(store: T) => { opened.push(store); return store }
  try {
    return {
      fasting: keep(await openFastingPreview()),
      journal: keep(await openJournalPreview()),
      profile: keep(await openProfilePreview()),
      kitchen: keep(await openKitchenPreview()),
      life: keep(await openLifePreview()),
      close,
    }
  } catch (error) {
    close()
    throw error
  }
}

/** The text of a backup file. With a password nothing readable leaves the device. */
export async function createBackup(password: string, now: () => number = Date.now) {
  const { fasting, journal, profile, kitchen, life, close } = await stores()
  let backup: Backup
  try {
    const [fasts, records] = [await fasting.read(), await journal.read()]
    backup = backupSchema.parse({
      app: 'ritmo', format: 1, exportedAt: new Date(now()).toISOString(), owner: ensureOwnerId(),
      fasting: [...(fasts.active ? [fasts.active] : []), ...fasts.history],
      journal: records.entries,
      profile: await profile.exportData(),
      kitchen: await kitchen.read(),
      life: await life.read(),
      ...(records.hydrationGoalMl === undefined ? {} : { hydrationGoalMl: records.hydrationGoalMl }),
    })
  } finally {
    close()
  }
  const json = JSON.stringify(backup)
  if (!password) return json
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await deriveKey(password, salt), new TextEncoder().encode(json))
  return JSON.stringify({
    app: 'ritmo', format: 1, encrypted: { salt: toBase64(salt), iv: toBase64(iv), data: toBase64(new Uint8Array(data)) },
  })
}

const parseJson = (text: string): unknown => {
  try { return JSON.parse(text) } catch { throw new BackupError('format') }
}

/** Validates the whole file before anything is written. */
export async function readBackup(text: string, password: string): Promise<Backup> {
  if (text.length > maxBytes) throw new BackupError('too_large')
  let value = parseJson(text)
  const sealed = encryptedBackupSchema.safeParse(value)
  if (sealed.success) {
    if (!password) throw new BackupError('password')
    const { salt, iv, data } = sealed.data.encrypted
    let clear: ArrayBuffer
    try {
      clear = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: fromBase64(iv) },
        await deriveKey(password, fromBase64(salt)), fromBase64(data))
    } catch {
      throw new BackupError('wrong_password')
    }
    value = parseJson(new TextDecoder().decode(clear))
  }
  const backup = backupSchema.safeParse(value)
  if (!backup.success) throw new BackupError('format')
  return backup.data
}

type Stores = Awaited<ReturnType<typeof stores>>

/** Whether anything was recorded here; visiting the profile screen alone does not count. */
async function hasRecords({ fasting, journal, profile, kitchen, life }: Stores) {
  const [fasts, records, person] = [await fasting.read(), await journal.read(), await profile.exportData()]
  const { displayName, birthDate, ageYears, heightCm, activityLevel, sexForCalculations } = person.profile ?? {}
  return !!fasts.active || fasts.history.length > 0 || records.entries.length > 0 || (await kitchen.read()).length > 0
    // Choices alone are not records of a person.
    || (await life.read()).some(row => row.kind !== 'settings')
    || !!(person.goal || person.fasting)
    || [displayName, birthDate, ageYears, heightCm, activityLevel, sexForCalculations].some(value => value != null)
}

/**
 * Whether restoring would mix the copy with records that may be another person's: there are
 * records here and the copy is not marked as made by this installation.
 */
export async function mixingRisk(backup: Backup): Promise<'other' | 'unknown' | null> {
  const opened = await stores()
  try {
    if (!await hasRecords(opened)) return null
    if (!backup.owner) return 'unknown'
    return backup.owner === ownerId() ? null : 'other'
  } finally {
    opened.close()
  }
}

/**
 * With `write` false only counts what would happen. Profile, fasts and the other records live in
 * separate databases, so a restore is not atomic across them; repeating it is harmless.
 */
export async function restoreBackup(backup: Backup, replace: boolean, write: boolean) {
  const opened = await stores()
  const { fasting, journal, profile, kitchen, life, close } = opened
  try {
    // An empty installation that receives a copy is the same person moving to it.
    const adopt = write && backup.owner && !await hasRecords(opened) ? backup.owner : null
    const result = {
      kitchen: await kitchen.restore(backup.kitchen ?? [], replace, write),
      life: await life.restore(backup.life ?? [], replace, write),
      profile: backup.profile ? await profile.restore(backup.profile, replace, write) : emptyCount(),
      fasting: await fasting.restore(backup.fasting, replace, write),
      journal: await journal.restore(backup.journal, backup.hydrationGoalMl, replace, write),
    }
    if (adopt) setOwnerId(adopt)
    return result
  } finally {
    close()
  }
}
