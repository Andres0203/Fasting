import { useEffect, useRef, useState } from 'react'
import { observeServiceWorker, type UpdateStatus } from './service-worker'

export function useUpdate() {
  const [status, setStatus] = useState<UpdateStatus>('idle')
  const observer = useRef<ReturnType<typeof observeServiceWorker> | null>(null)

  useEffect(() => {
    if (import.meta.env.DEV || !('serviceWorker' in navigator)) return
    const monitor = observeServiceWorker(navigator.serviceWorker, setStatus)
    observer.current = monitor
    window.addEventListener('pageshow', monitor.refresh)
    document.addEventListener('visibilitychange', monitor.refresh)
    return () => {
      window.removeEventListener('pageshow', monitor.refresh)
      document.removeEventListener('visibilitychange', monitor.refresh)
      monitor.dispose()
      observer.current = null
    }
  }, [])

  return { status, retry: () => void observer.current?.check() }
}
