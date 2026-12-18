/** Completed civil anniversaries. Inputs have already been validated as YYYY-MM-DD. */
export function completedCivilYears(birthDate: string, asOf: string): number {
  const years = Number(asOf.slice(0, 4)) - Number(birthDate.slice(0, 4))
  return asOf.slice(5) < birthDate.slice(5) ? years - 1 : years
}

export function civilDateInTimezone(instant: Date, timezone: string): string {
  const parts = new Intl.DateTimeFormat('en', {
    calendar: 'iso8601', numberingSystem: 'latn', timeZone: timezone,
    year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(instant)
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((value) => value.type === type)!.value
  return `${part('year').padStart(4, '0')}-${part('month')}-${part('day')}`
}
