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

export function startProblem(start: number, now: number, previousEnd: string | null) {
  if (!Number.isFinite(start)) return 'Indica una fecha y hora completas.'
  if (start > now) return 'El inicio no puede estar en el futuro.'
  if (previousEnd !== null && start < Date.parse(previousEnd)) {
    return 'El inicio no puede ser anterior al final del último ayuno registrado.'
  }
  return null
}
