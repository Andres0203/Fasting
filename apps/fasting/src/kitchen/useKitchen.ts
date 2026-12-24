import { useEffect, useRef, useState } from 'react'
import { DomainError } from '../data/errors/domain-error'
import type { KitchenRecord } from '../data/schemas/kitchen'
import { openKitchenPreview, type KitchenPreview } from '../domain/kitchen/preview'

const changed = 'ritmo-kitchen-changed'

function message(error: unknown) {
  if (error instanceof DomainError) {
    if (error.code === 'CONFLICT') return 'El registro cambió en otra pestaña. Revisa los datos actualizados.'
    if (error.code === 'VALIDATION_ERROR') return 'No se guardó. Revisa que no falte el nombre.'
    if (error.code === 'QUOTA_EXCEEDED') return 'El dispositivo no tiene espacio para guardar los cambios.'
  }
  return 'El almacenamiento local no está disponible. Vuelve a intentarlo.'
}

export function useKitchen() {
  const [store, setStore] = useState<KitchenPreview | null>(null)
  const [records, setRecords] = useState<KitchenRecord[] | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)

  useEffect(() => {
    let live = true
    let opened: KitchenPreview | undefined
    async function refresh() {
      try {
        const next = await opened!.read()
        if (live) { setRecords(next); setError('') }
      } catch (error) {
        if (live) setError(message(error))
      }
    }
    const reload = () => { if (opened) void refresh() }
    void openKitchenPreview().then(async value => {
      if (!live) { value.close(); return }
      opened = value
      setStore(value)
      await refresh()
    }).catch(error => { if (live) setError(message(error)) })
    document.addEventListener('visibilitychange', reload)
    window.addEventListener(changed, reload)
    return () => {
      live = false
      document.removeEventListener('visibilitychange', reload)
      window.removeEventListener(changed, reload)
      opened?.close()
    }
  }, [])

  async function write(operation: (store: KitchenPreview) => Promise<unknown>) {
    if (!store || busyRef.current) return false
    busyRef.current = true
    setBusy(true)
    let failure = ''
    try {
      await operation(store)
    } catch (error) {
      failure = message(error)
    }
    try {
      setRecords(await store.read())
    } catch (error) {
      failure ||= message(error)
    }
    setError(failure)
    if (!failure) window.dispatchEvent(new Event(changed))
    setBusy(false)
    busyRef.current = false
    return !failure
  }

  return { records, error, busy, write }
}

export type Kitchen = ReturnType<typeof useKitchen>
