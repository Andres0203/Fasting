import { useEffect, useRef, useState } from 'react'
import { DomainError } from '../data/errors/domain-error'
import type { JournalDraft, JournalKind } from '../data/schemas/journal'
import { openJournalPreview, type JournalData, type JournalPreview } from '../domain/journal/preview'

export function journalMessage(error: unknown) {
  if (error instanceof DomainError) {
    if (error.code === 'CONFLICT') return 'El registro cambió en otra pestaña. Revisa los datos actualizados.'
    if (error.code === 'VALIDATION_ERROR') return 'No se guardó. Revisa los campos; la hora no puede estar en el futuro.'
    if (error.code === 'QUOTA_EXCEEDED') return 'El dispositivo no tiene espacio para guardar los cambios.'
  }
  return 'El almacenamiento local no está disponible. Vuelve a intentarlo.'
}

// Cards on the same screen keep separate copies; each reloads when another one writes.
const changed = 'ritmo-journal-changed'

export function useJournal() {
  const [store, setStore] = useState<JournalPreview | null>(null)
  const [data, setData] = useState<JournalData | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [storing, setStoring] = useState(false)
  const busyRef = useRef(false)
  const latestDraft = useRef(0)

  useEffect(() => {
    let live = true
    let opened: JournalPreview | undefined
    async function refresh() {
      try {
        const next = await opened!.read()
        if (live) { setData(next); setError('') }
      } catch (error) {
        if (live) setError(journalMessage(error))
      }
    }
    const visible = () => { if (opened && document.visibilityState === 'visible') void refresh() }
    void openJournalPreview().then(async value => {
      if (!live) { value.close(); return }
      opened = value
      setStore(value)
      await refresh()
    }).catch(error => { if (live) setError(journalMessage(error)) })
    const reload = () => { if (opened) void refresh() }
    document.addEventListener('visibilitychange', visible)
    window.addEventListener(changed, reload)
    return () => {
      live = false
      document.removeEventListener('visibilitychange', visible)
      window.removeEventListener(changed, reload)
      opened?.close()
    }
  }, [])

  async function write(operation: (store: JournalPreview) => Promise<unknown>, done: string) {
    if (!store || busyRef.current) return false
    busyRef.current = true
    setBusy(true)
    setNotice('')
    setError('')
    let failure = ''
    try {
      await operation(store)
    } catch (error) {
      failure = journalMessage(error)
    }
    try {
      setData(await store.read())
    } catch (error) {
      failure ||= journalMessage(error)
    }
    setError(failure)
    if (!failure) {
      setNotice(done)
      window.dispatchEvent(new Event(changed))
    }
    setBusy(false)
    busyRef.current = false
    return !failure
  }

  /** The screen updates at once; only the latest write may report the draft as stored. */
  function keepDraft(draft: JournalDraft) {
    setData(data => data && { ...data, drafts: [...data.drafts.filter(row => row.kind !== draft.kind), draft] })
    setStoring(true)
    const sequence = ++latestDraft.current
    void store!.saveDraft(draft).then(
      () => { if (sequence === latestDraft.current) setStoring(false) },
      error => setError(journalMessage(error)),
    )
  }

  function dropDraft(kind: JournalKind) {
    setData(data => data && { ...data, drafts: data.drafts.filter(row => row.kind !== kind) })
    void store!.discardDraft(kind).catch(error => setError(journalMessage(error)))
  }

  return { data, error, notice, busy, storing, write, keepDraft, dropDraft }
}

export type Journal = ReturnType<typeof useJournal>
