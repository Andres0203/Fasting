import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { resolvePendingChanges, type ChangeDecision, type PendingChanges } from './pending-changes'

export function usePendingChanges(changes: PendingChanges) {
  const action = useRef<(() => void) | null>(null)
  const resolving = useRef(false)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)

  const dirty = changes.hasChanges()
  useEffect(() => {
    if (!dirty) return
    function warnOnUnload(event: BeforeUnloadEvent) {
      if (changes.hasChanges()) {
        event.preventDefault()
        event.returnValue = true
      }
    }
    window.addEventListener('beforeunload', warnOnUnload)
    return () => window.removeEventListener('beforeunload', warnOnUnload)
  }, [changes, dirty])

  function protect(next: () => void) {
    if (action.current) return
    if (!changes.hasChanges()) {
      next()
      return
    }
    action.current = next
    setError(false)
    setOpen(true)
  }

  async function decide(decision: ChangeDecision) {
    if (!action.current || resolving.current) return
    resolving.current = true
    setBusy(true)
    setError(false)
    let proceed: boolean
    try {
      proceed = await resolvePendingChanges(changes, decision)
    } catch {
      setError(true)
      return
    } finally {
      resolving.current = false
      setBusy(false)
    }
    if (decision !== 'stay' && !proceed) {
      setError(true)
      return
    }
    const next = action.current
    action.current = null
    setOpen(false)
    if (proceed) next()
  }

  function navigate(event: MouseEvent<HTMLAnchorElement>) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey
      || event.shiftKey || event.altKey || !changes.hasChanges()) return
    event.preventDefault()
    const href = event.currentTarget.href
    protect(() => window.location.assign(href))
  }

  return { open, busy, error, protect, decide, navigate }
}
