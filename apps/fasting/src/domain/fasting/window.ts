import { type FastingPreference } from '../../data/schemas/fasting'

function asTime(minutes: number): string {
  const hour = String(Math.floor(minutes / 60)).padStart(2, '0')
  return `${hour}:${String(minutes % 60).padStart(2, '0')}`
}

/** Wall-clock plan from a validated preference. Does not represent a session or instant. */
export function describeFastingWindow(preference: FastingPreference) {
  if (preference.mode === 'disabled') return null
  const eatingMinutes = 1440 - preference.fastingMinutes
  if (preference.mode === 'flexible') return { eatingMinutes, usualEnd: null }
  const [hour, minute] = preference.usualStartTime.split(':').map(Number)
  const end = hour * 60 + minute + preference.fastingMinutes
  return {
    eatingMinutes,
    usualEnd: { time: asTime(end % 1440), nextDay: end >= 1440 },
  }
}
