/** When a copy was last handed to the person, on this device. */
export const lastBackupKey = 'ritmo-last-backup'

/**
 * Reminder text once there is a week of records without a copy, or null.
 * `oldest` is the instant of the oldest record kept here.
 */
export function backupReminder(oldest: string | null, last: string | null, now: number) {
  if (oldest === null) return null
  const since = Date.parse(last ?? oldest)
  const days = Math.floor((now - since) / 86_400_000)
  if (!(days >= 7)) return null
  return last === null ? 'Aún no tienes una copia de seguridad.' : `Tu última copia es de hace ${days} días.`
}
