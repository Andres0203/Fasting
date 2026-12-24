import { useEffect, useState } from 'react'
import type { FastSession } from '../data/schemas/fast-session'
import { openFastingPreview } from '../domain/fasting/preview'

/** The finished fasts, read once for screens that only look at them. */
export function useFasts() {
  const [fasts, setFasts] = useState<FastSession[] | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let live = true
    void openFastingPreview().then(async store => {
      try {
        const { history } = await store.read()
        if (live) setFasts(history)
      } finally {
        store.close()
      }
    }).catch(() => { if (live) setFailed(true) })
    return () => { live = false }
  }, [])
  return { fasts, failed }
}
