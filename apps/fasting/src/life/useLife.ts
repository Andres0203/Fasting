import { useEffect, useRef, useState } from 'react'
import type { LifeRecord } from '../data/schemas/life'
import { lastDays, localDay, recommendedGoalMl } from '../domain/journal/summary'
import { reviewDue } from '../domain/life/constancy'
import { lifeState, activeDays } from '../domain/life/engine'
import { insights } from '../domain/life/insights'
import { companionMessage } from '../domain/life/messages'
import { openLifePreview, type LifePreview } from '../domain/life/preview'
import { useDisplay, type ApplyAppearance } from '../journal/useDisplay'
import { useJournal } from '../journal/useJournal'
import { useKitchen } from '../kitchen/useKitchen'

const changed = 'ritmo-life-changed'

/** The game state, recomputed from the records each time one of them changes. */
export function useLife(applyAppearance: ApplyAppearance) {
  const journal = useJournal()
  const kitchen = useKitchen()
  const display = useDisplay(applyAppearance)
  const [store, setStore] = useState<LifePreview | null>(null)
  const [life, setLife] = useState<LifeRecord[] | null>(null)
  const [error, setError] = useState('')
  const failed = 'No se pudo abrir Ritmo Life en este dispositivo.'

  useEffect(() => {
    let live = true
    let opened: LifePreview | undefined
    const refresh = () => { void opened?.read().then(rows => { if (live) setLife(rows) }, () => { if (live) setError(failed) }) }
    void openLifePreview().then(value => {
      if (!live) { value.close(); return }
      opened = value
      setStore(value)
      refresh()
    }).catch(() => { if (live) setError(failed) })
    window.addEventListener(changed, refresh)
    return () => { live = false; window.removeEventListener(changed, refresh); opened?.close() }
  }, [])

  async function write(operation: (store: LifePreview) => Promise<unknown>) {
    if (!store) return false
    try {
      await operation(store)
      setError('')
      window.dispatchEvent(new Event(changed))
      return true
    } catch {
      setError('No se guardó. Vuelve a intentarlo.')
      return false
    }
  }

  const data = journal.data
  const records = kitchen.records
  const today = localDay(new Date().toISOString())
  const ready = data && records && life && display
  const goal = data?.hydrationGoalMl === undefined ? recommendedGoalMl(display?.sex ?? null) : data.hydrationGoalMl
  const state = ready ? lifeState({ entries: data.entries, kitchen: records, life, hydrationGoalMl: goal, today }) : null

  // Experience gained while the screen is open is celebrated for a few seconds.
  const seen = useRef<number | null>(null)
  const [earned, setEarned] = useState(0)
  const xp = state?.xp ?? null
  useEffect(() => {
    if (xp === null) return
    const before = seen.current
    seen.current = xp
    if (before === null || xp <= before) return
    setEarned(xp - before)
    const timer = setTimeout(() => setEarned(0), 6000)
    return () => clearTimeout(timer)
  }, [xp])

  const pending = state?.settings.enabled ? state.pending.join(' ') : ''
  useEffect(() => {
    if (pending && store) void write(value => value.unlock(pending.split(' ')))
  }, [pending, store])

  let message = null
  if (ready && state) {
    const days = activeDays(data.entries, records)
    const previous = lastDays(today, 31).slice(1).findIndex(day => days.has(day))
    message = companionMessage({
      personality: state.settings.personality, today, away: days.size === 0 || days.has(today) ? 0 : previous < 0 ? 30 : previous,
      pause: state.constancy.today, weekMet: state.constancy.met, everRecorded: days.size > 0,
      insights: insights(data.entries, records, today).filter(row => !state.quieted.has(row.id)), earned,
      review: reviewDue(today, state.constancy.done, !!state.reflection),
    })
  }
  return { state, message, earned, today, write, error: error || journal.error || kitchen.error }
}

export type Life = ReturnType<typeof useLife>
