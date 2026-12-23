import type { FastSession } from '../../data/schemas/fast-session'

const two = (value: number) => String(value).padStart(2, '0')

/** Pure view of an ongoing fast at `now`. A clock moved backwards never yields negative time. */
export function fastingProgress(session: Pick<FastSession, 'startedAt' | 'targetMinutes'>, now: number) {
  const start = Date.parse(session.startedAt)
  const target = session.targetMinutes * 60_000
  const elapsed = Math.max(0, now - start)
  return {
    elapsed,
    remaining: Math.max(0, target - elapsed),
    ratio: Math.min(1, elapsed / target),
    plannedEnd: new Date(start + target),
  }
}

export function clockLabel(milliseconds: number, round: 'floor' | 'ceil' = 'floor') {
  const seconds = Math[round](milliseconds / 1000)
  return `${two(Math.floor(seconds / 3600))}:${two(Math.floor(seconds / 60) % 60)}:${two(seconds % 60)}`
}

export function spanLabel(startedAt: string, endedAt: string) {
  const minutes = Math.floor((Date.parse(endedAt) - Date.parse(startedAt)) / 60_000)
  return `${Math.floor(minutes / 60)} h ${two(minutes % 60)} min`
}

/** Value of a datetime-local control, in the device's local time. */
export function toLocalInput(instant: string) {
  const date = new Date(instant)
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}T${two(date.getHours())}:${two(date.getMinutes())}`
}

/**
 * Why a fast cannot have these instants, or null if it can. `end` null means ongoing.
 * `others` are the remaining records; fasts never overlap.
 */
export function timesProblem(start: number, end: number | null, now: number,
  others: readonly { startedAt: string; endedAt: string | null }[]) {
  if (!Number.isFinite(start) || (end !== null && !Number.isFinite(end))) return 'Indica una fecha y hora completas.'
  if (start > now) return 'El inicio no puede estar en el futuro.'
  if (end !== null && end > now) return 'El final no puede estar en el futuro.'
  if (end !== null && end < start) return 'El final no puede ser anterior al inicio.'
  const overlaps = others.some(other => start < (other.endedAt === null ? Infinity : Date.parse(other.endedAt))
    && (end ?? Infinity) > Date.parse(other.startedAt))
  return overlaps ? 'Las horas se cruzan con otro ayuno registrado.' : null
}

/** An untouched control keeps the stored instant, including the seconds it cannot show. */
export function fromLocalInput(value: string, original: string | null) {
  return original !== null && value === toLocalInput(original) ? Date.parse(original) : new Date(value).getTime()
}
