import { useState } from 'react'
import { PrimaryButton, SecondaryButton } from '../../../../packages/shared-ui/components'
import type { UpdateStatus } from './service-worker'

export function UpdateNotice({ status, retry, protect }: {
  status: UpdateStatus
  retry: () => void
  protect: (action: () => void) => void
}) {
  const [dismissed, setDismissed] = useState(false)
  const [prepared, setPrepared] = useState(false)
  if (status === 'idle') return null

  if (status === 'waiting' && dismissed) {
    return <SecondaryButton onClick={() => setDismissed(false)}>Ver actualización</SecondaryButton>
  }

  return (
    <aside className="update-notice space-y-2" aria-label="Actualización de Ritmo">
      {status === 'error' ? (
        <>
          <p role="status">No se pudo preparar la aplicación sin conexión. Puedes volver a intentarlo.</p>
          <SecondaryButton onClick={retry}>Reintentar comprobación</SecondaryButton>
        </>
      ) : status === 'ready' ? (
        <>
          <p role="status">Hay una versión activa. Guarda tus cambios antes de recargar.</p>
          <PrimaryButton onClick={() => protect(() => window.location.reload())}>Recargar esta pestaña</PrimaryButton>
        </>
      ) : (
        <>
          <p role="status">{prepared
            ? 'Cierra todas las pestañas y ventanas de Ritmo, incluida esta. Guarda o descarta los cambios en cada una antes de cerrarla. Luego vuelve a abrir Ritmo.'
            : 'Hay una actualización lista. Ritmo mantendrá esta versión mientras alguna pestaña la esté usando.'}</p>
          <div className="flex flex-wrap gap-2">
            {!prepared && (
              <PrimaryButton onClick={() => protect(() => setPrepared(true))}>Preparar cierre para actualizar</PrimaryButton>
            )}
            <SecondaryButton onClick={() => {
              setPrepared(false)
              setDismissed(true)
            }}>Más tarde</SecondaryButton>
          </div>
        </>
      )}
    </aside>
  )
}
