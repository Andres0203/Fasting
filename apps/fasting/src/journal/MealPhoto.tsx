import { Camera, Settings2 } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { PrimaryButton, SecondaryButton } from '../../../../packages/shared-ui/components'
import type { MealAnalysis } from '../data/schemas/meal-analysis'
import { toLocalInput } from '../domain/fasting/timer'
import { analyzeMeal, compressPhoto, forgetCamera, loadCamera, saveCamera, type CameraConfig } from './meal-camera'
import type { Journal } from './useJournal'

const confidence = { low: 'baja', medium: 'media', high: 'alta' }

function Setup({ config, onChange }: { config: CameraConfig | null; onChange: (config: CameraConfig | null) => void }) {
  const [url, setUrl] = useState(config?.url ?? '')
  const [code, setCode] = useState(config?.code ?? '')
  const [problem, setProblem] = useState('')
  return (
    <form className="space-y-3" noValidate aria-label="Configurar cámara" onSubmit={event => {
      event.preventDefault()
      try { onChange(saveCamera(url, code)); setProblem('') }
      catch { setProblem('Escribe la dirección https del servidor y un código de al menos 16 caracteres.') }
    }}>
      <label className="profile-field">Dirección del servidor
        <input type="url" inputMode="url" autoCapitalize="none" autoCorrect="off" value={url}
          placeholder="https://" onChange={event => setUrl(event.target.value)} />
      </label>
      <label className="profile-field">Código de acceso
        <input type="password" autoComplete="off" value={code} onChange={event => setCode(event.target.value)} />
      </label>
      {problem && <p role="alert">{problem}</p>}
      <div className="flex flex-wrap gap-2">
        <SecondaryButton type="submit">Guardar configuración</SecondaryButton>
        {config && <SecondaryButton onClick={() => { forgetCamera(); setUrl(''); setCode(''); onChange(null) }}>Quitar</SecondaryButton>}
      </div>
    </form>
  )
}

/** Photo → estimate → editable draft. Nothing is recorded until the meal form is saved. */
export function MealPhoto({ journal, showCalories, heading }: { journal: Journal; showCalories: boolean; heading: ReactNode }) {
  const [settings, setSettings] = useState(false)
  const [config, setConfig] = useState(loadCamera)
  const [photo, setPhoto] = useState('')
  const [detail, setDetail] = useState('')
  const [result, setResult] = useState<MealAnalysis | null>(null)
  const [problem, setProblem] = useState('')
  const [working, setWorking] = useState(false)
  const pending = journal.data!.drafts.some(row => row.kind === 'meal')

  function reset() { setPhoto(''); setDetail(''); setResult(null); setProblem('') }

  async function pick(file: File | undefined) {
    if (!file) return
    reset()
    try { setPhoto(await compressPhoto(file)) }
    catch { setProblem('No se pudo leer esa imagen.') }
  }

  async function analyze() {
    if (working) return
    setWorking(true)
    setProblem('')
    try { setResult(await analyzeMeal(config!, { image: photo, detail: detail.trim() })) }
    catch (error) { setProblem((error as Error).message) }
    setWorking(false)
  }

  function use(found: MealAnalysis) {
    const total = (key: 'kcalMin' | 'kcalMax') => String(found.items.reduce((sum, item) => sum + item[key], 0))
    journal.keepDraft({
      kind: 'meal', entryId: null, revision: null,
      values: {
        type: '',
        description: found.items.map(item => item.name).join(', '),
        portion: found.items.map(item => item.portion).filter(Boolean).join(', ').slice(0, 120),
        kcalMin: total('kcalMin'), kcalMax: total('kcalMax'),
        at: toLocalInput(new Date().toISOString()), notes: '',
      },
    })
    reset()
  }

  return (
    <div className="space-y-3">
      <div className="card-head">
        {heading}
        {config && (
          <label className="button button-secondary file-button round-action" title="Foto de la comida">
            <Camera size={20} strokeWidth={1.7} aria-hidden="true" /><span className="sr-only">Foto de la comida</span>
            <input type="file" accept="image/*" className="sr-only" disabled={working}
              onChange={event => { void pick(event.target.files?.[0]); event.target.value = '' }} />
          </label>
        )}
        <SecondaryButton className="round-action" aria-expanded={settings}
          aria-label={config ? 'Ajustes de la cámara' : 'Activar la cámara'} title={config ? 'Ajustes de la cámara' : 'Activar la cámara'}
          onClick={() => setSettings(!settings)}>
          {config ? <Settings2 size={20} strokeWidth={1.7} aria-hidden="true" /> : <Camera size={20} strokeWidth={1.7} aria-hidden="true" />}
        </SecondaryButton>
      </div>
      {settings && <Setup config={config} onChange={setConfig} />}
      {photo && config && (
        <section className="space-y-3" aria-label="Análisis de la foto">
          <img className="meal-preview" src={photo} alt="Foto elegida" />
          {!result && (
            <>
              <label className="profile-field">Detalles que no se ven (opcional)
                <input maxLength={300} value={detail} placeholder="Aceite, salsa, cuánto comiste…"
                  onChange={event => setDetail(event.target.value)} />
              </label>
              <p className="text-muted">Al analizar, la foto y este texto se envían a OpenAI, que puede conservarlos
                hasta 30 días para detectar abusos. No incluyas rostros ni documentos.</p>
              <div className="flex flex-wrap gap-2">
                <PrimaryButton disabled={working} onClick={() => void analyze()}>Analizar</PrimaryButton>
                <SecondaryButton disabled={working} onClick={reset}>Descartar foto</SecondaryButton>
              </div>
            </>
          )}
          {working && <p role="status">Analizando…</p>}
          {result && (
            <>
              {result.items.length === 0 ? <p>No se reconoció comida en la foto.</p> : (
                <ul className="fast-history">
                  {result.items.map((item, index) => (
                    <li key={index}>
                      <p className="font-medium">{item.name}</p>
                      <p>{item.portion}{showCalories && ` · ${item.kcalMin}–${item.kcalMax} kcal`}</p>
                    </li>
                  ))}
                </ul>
              )}
              <p>{result.assumptions}</p>
              <p className="text-muted">Estimación aproximada, confianza {confidence[result.confidence]}. Revísala antes de guardar.</p>
              {pending && <p className="text-muted">Primero guarda o descarta la comida que tienes a medias.</p>}
              <div className="flex flex-wrap gap-2">
                {result.items.length > 0 && <PrimaryButton disabled={pending} onClick={() => use(result)}>Usar en el registro</PrimaryButton>}
                <SecondaryButton onClick={reset}>Descartar</SecondaryButton>
              </div>
            </>
          )}
        </section>
      )}
      {problem && <p role="alert">{problem}</p>}
    </div>
  )
}
