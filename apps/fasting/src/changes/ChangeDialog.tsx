import { useEffect, useRef } from 'react'
import { PrimaryButton, SecondaryButton } from '../../../../packages/shared-ui/components'
import type { ChangeDecision } from './pending-changes'

export function ChangeDialog({ decide, busy, error }: {
  decide: (decision: ChangeDecision) => void
  busy: boolean
  error: boolean
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])

  return (
    <dialog
      ref={dialog}
      className="change-dialog space-y-4"
      aria-labelledby="changes-title"
      onCancel={(event) => {
        event.preventDefault()
        decide('stay')
      }}
    >
      <h2 id="changes-title">Cambios pendientes</h2>
      <p>Guarda los cambios o descártalos antes de continuar.</p>
      {error && <p role="alert">Aún hay cambios pendientes. Revisa la edición o vuelve a intentarlo.</p>}
      <div className="flex flex-wrap gap-2">
        <SecondaryButton autoFocus disabled={busy} onClick={() => decide('stay')}>Seguir editando</SecondaryButton>
        <PrimaryButton loading={busy} onClick={() => decide('save')}>Guardar y continuar</PrimaryButton>
        <SecondaryButton disabled={busy} onClick={() => decide('discard')}>Descartar y continuar</SecondaryButton>
      </div>
    </dialog>
  )
}
