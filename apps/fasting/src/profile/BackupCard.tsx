import { useState } from 'react'
import { GlassCard, PrimaryButton, SecondaryButton } from '../../../../packages/shared-ui/components'
import type { Backup, RestoreCount } from '../data/schemas/backup'
import { BackupError, createBackup, mixingRisk, readBackup, restoreBackup } from '../domain/backup/backup'
import { lastBackupKey } from '../domain/backup/reminder'
import { Section } from '../journal/EntryList'

const reasons = {
  format: 'Ese archivo no es una copia de Ritmo válida.',
  password: 'La copia tiene contraseña. Escríbela y vuelve a revisarla.',
  wrong_password: 'La contraseña no abre esta copia, o el archivo está dañado.',
  too_large: 'El archivo es demasiado grande.',
}
const message = (error: unknown) => error instanceof BackupError ? reasons[error.reason]
  : 'No se pudo leer el almacenamiento local. No se cambió nada más.'

type Plan = Awaited<ReturnType<typeof restoreBackup>>
const sum = (plan: Plan, key: keyof RestoreCount) => plan.profile[key] + plan.fasting[key] + plan.journal[key] + plan.kitchen[key]

/** The share sheet is how an installed iPhone app saves to Files or iCloud. */
function save(file: File) {
  const saved = () => localStorage.setItem(lastBackupKey, new Date().toISOString())
  if (navigator.canShare?.({ files: [file] })) {
    // A dismissed share sheet rejects: that copy was not saved.
    void navigator.share({ files: [file] }).then(saved, () => undefined)
    return
  }
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = file.name
  link.click()
  saved()
  setTimeout(() => URL.revokeObjectURL(link.href), 1000)
}

function Export() {
  const [password, setPassword] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [problem, setProblem] = useState('')
  const [working, setWorking] = useState(false)

  return (
    <form className="space-y-3" noValidate aria-label="Crear copia" onSubmit={event => {
      event.preventDefault()
      setWorking(true)
      setProblem('')
      // Prepared first and saved with a second tap: iOS only shares right after a tap.
      void createBackup(password).then(
        text => setFile(new File([text], `ritmo-copia-${new Date().toISOString().slice(0, 10)}.json`, { type: 'application/json' })),
        error => setProblem(message(error)),
      ).finally(() => setWorking(false))
    }}>
      <label className="profile-field">Contraseña (opcional, recomendada)
        <input type="password" autoComplete="new-password" value={password}
          onChange={event => { setPassword(event.target.value); setFile(null) }} />
      </label>
      <p className="text-muted">Con contraseña el archivo queda cifrado. Si la olvidas, esa copia no se puede recuperar.</p>
      <div className="flex flex-wrap gap-2">
        <SecondaryButton type="submit" disabled={working}>{working ? 'Preparando…' : 'Preparar copia'}</SecondaryButton>
        {file && <PrimaryButton onClick={() => save(file)}>Guardar archivo</PrimaryButton>}
      </div>
      {file && <p role="status">Copia lista: {file.name}. Guárdala fuera de la app, por ejemplo en Archivos o iCloud.</p>}
      {problem && <p role="alert">{problem}</p>}
    </form>
  )
}

function Restore() {
  const [text, setText] = useState('')
  const [password, setPassword] = useState('')
  const [review, setReview] = useState<{ backup: Backup; plan: Plan; risk: Awaited<ReturnType<typeof mixingRisk>> } | null>(null)
  const [mine, setMine] = useState(false)
  const [replace, setReplace] = useState(false)
  const [done, setDone] = useState('')
  const [problem, setProblem] = useState('')
  const [working, setWorking] = useState(false)

  async function run(task: () => Promise<void>) {
    if (working) return
    setWorking(true)
    setProblem('')
    try { await task() }
    catch (error) { setProblem(message(error)) }
    setWorking(false)
  }

  const open = (content: string) => run(async () => {
    const backup = await readBackup(content, password)
    setMine(false)
    setReview({ backup, plan: await restoreBackup(backup, false, false), risk: await mixingRisk(backup) })
  })

  function pick(file: File | undefined) {
    if (!file) return
    setReview(null)
    setDone('')
    setReplace(false)
    void file.text().then(content => { setText(content); void open(content) })
  }

  return (
    <div className="space-y-3">
      <label className="profile-field">Archivo de copia
        <input type="file" accept=".json,application/json" onChange={event => { pick(event.target.files?.[0]); event.target.value = '' }} />
      </label>
      {text && !review && (
        <>
          <label className="profile-field">Contraseña de la copia
            <input type="password" autoComplete="off" value={password} onChange={event => setPassword(event.target.value)} />
          </label>
          <SecondaryButton disabled={working} onClick={() => void open(text)}>Revisar copia</SecondaryButton>
        </>
      )}
      {review && (
        <section className="space-y-3" aria-label="Revisión de la copia">
          <p className="font-medium">Copia del {new Intl.DateTimeFormat('es-CO', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(review.backup.exportedAt))}</p>
          <ul>
            <li>Nuevos: {sum(review.plan, 'added')}</li>
            <li>Ya los tienes: {sum(review.plan, 'same')}</li>
            <li>Distintos a los tuyos: {sum(review.plan, 'kept')}</li>
            {sum(review.plan, 'rejected') > 0 && <li>No se pueden restaurar (se cruzan con otro ayuno): {sum(review.plan, 'rejected')}</li>}
          </ul>
          {sum(review.plan, 'kept') > 0 && (
            <label className="choice">
              <input type="checkbox" checked={replace} onChange={event => setReplace(event.target.checked)} />
              Reemplazar los distintos con los de la copia
            </label>
          )}
          {review.risk && (
            <>
              <p className="caution" role="alert">
                {review.risk === 'other' ? 'Esta copia viene de otra instalación de Ritmo.' : 'Esta copia no dice de qué instalación viene.'}
                {' '}Restaurarla mezcla sus registros, gustos y alergias con los de este teléfono, y eso no se puede deshacer.
              </p>
              <label className="choice">
                <input type="checkbox" checked={mine} onChange={event => setMine(event.target.checked)} />
                Son registros míos: quiero mezclarlos
              </label>
            </>
          )}
          <p className="text-muted">Restaurar no borra nada. Lo que hayas borrado después de la copia volverá a aparecer.</p>
          <div className="flex flex-wrap gap-2">
            <PrimaryButton disabled={working || (!!review.risk && !mine)} onClick={() => void run(async () => {
              const result = await restoreBackup(review.backup, replace, true)
              setDone(`Restaurado: ${sum(result, 'added')} nuevos y ${sum(result, 'replaced')} reemplazados.`)
              setReview(null)
              setText('')
              setPassword('')
            })}>Restaurar</PrimaryButton>
            <SecondaryButton disabled={working} onClick={() => { setReview(null); setText(''); setPassword('') }}>Cancelar</SecondaryButton>
          </div>
        </section>
      )}
      {done && <p role="status">{done}</p>}
      {problem && <p role="alert">{problem}</p>}
    </div>
  )
}

export default function BackupCard() {
  return (
    <GlassCard className="space-y-3" aria-labelledby="backup-heading">
      <h2 id="backup-heading">Copia de seguridad</h2>
      <p>Tu perfil, ayunos, comidas, cocina, bebidas, peso, medidas y bienestar en un archivo que guardas tú. No incluye
        el código de la cámara ni registros a medias.</p>
      <Section title="Crear una copia">{() => <Export />}</Section>
      <Section title="Restaurar una copia">{() => <Restore />}</Section>
    </GlassCard>
  )
}
