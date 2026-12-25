/** What the person chose, kept on this device. */
export type ReminderSettings = { water: boolean; from: string; to: string; every: number; fast: boolean; weekly: boolean; weekday: number; weeklyTime: string }

export const settingsKey = 'ritmo-reminders'
export const defaultSettings: ReminderSettings = { water: false, from: '08:00', to: '20:00', every: 2, fast: false, weekly: false, weekday: 0, weeklyTime: '18:00' }

export function loadSettings(): ReminderSettings | null {
  try {
    const value = JSON.parse(localStorage.getItem(settingsKey) ?? 'null') as Partial<ReminderSettings> | null
    return value ? { ...defaultSettings, ...value } : null
  } catch {
    return null
  }
}

const minutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5))

/** Local times for water, from the first to the last hour chosen. The window may cross midnight. */
export function waterTimes({ water, from, to, every }: ReminderSettings) {
  if (!water || !/^\d\d:\d\d/.test(from) || !/^\d\d:\d\d/.test(to) || !(every >= 1)) return []
  const start = minutes(from)
  const length = (minutes(to) - start + 1440) % 1440
  const times: string[] = []
  for (let step = 0; step <= length && times.length < 24; step += every * 60) {
    const at = (start + step) % 1440
    times.push(`${String(Math.floor(at / 60)).padStart(2, '0')}:${String(at % 60).padStart(2, '0')}`)
  }
  return times
}
