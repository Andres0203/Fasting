import { mealAnalysisSchema, type AnalysisRequest, type EstimateRequest } from '../data/schemas/meal-analysis'
import { menuSchema, type MenuRequest } from '../data/schemas/menu'
import { pantrySchema, type PantryRequest } from '../data/schemas/pantry'
import { patternsSchema, type PatternsRequest } from '../data/schemas/patterns'
import { recipesSchema, type RecipesRequest } from '../data/schemas/recipes'

// Server address and access code live on this device only; the provider key never does.
const key = 'ritmo-camera'
export type CameraConfig = { url: string; code: string }

export function loadCamera(): CameraConfig | null {
  try {
    const value = JSON.parse(localStorage.getItem(key) ?? 'null') as Partial<CameraConfig> | null
    return value?.url && value.code ? { url: value.url, code: value.code } : null
  } catch {
    return null
  }
}

/** Only an HTTPS origin: the code and the photo must not travel in the clear. */
export function saveCamera(url: string, code: string): CameraConfig {
  const parsed = new URL(url.trim())
  if (parsed.protocol !== 'https:' || code.trim().length < 16) throw new Error('config')
  const config = { url: parsed.origin, code: code.trim() }
  localStorage.setItem(key, JSON.stringify(config))
  return config
}

export const forgetCamera = () => localStorage.removeItem(key)

/** Smaller upload, lower cost, and redrawing drops the EXIF data (including location). */
export async function compressPhoto(file: Blob, side = 1024) {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  return canvas.toDataURL('image/jpeg', 0.8)
}

const messages: Record<string, string> = {
  code: 'El código de acceso no coincide con el del servidor.',
  budget: 'Se alcanzó el tope de gasto del mes. Puedes seguir registrando a mano.',
  too_large: 'La foto es demasiado grande.',
  provider: 'El servicio de análisis no respondió. Inténtalo más tarde o registra a mano.',
  incomplete: 'No se obtuvo un resultado utilizable. Inténtalo de nuevo más tarde.',
  not_found: 'El servidor todavía no tiene esta función: hay que publicarlo de nuevo.',
}
const unreachable = 'No se pudo conectar con el servidor. Revisa tu conexión y la dirección configurada.'

async function send(config: CameraConfig, path: string, request: unknown) {
  let response: Response
  try {
    response = await fetch(`${config.url}${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.code}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
      signal: AbortSignal.timeout(60_000),
    })
  } catch {
    throw new Error(unreachable)
  }
  const body = await response.json().catch(() => null) as { error?: string } | null
  if (!response.ok) throw new Error(messages[body?.error ?? ''] ?? unreachable)
  return body
}

export async function analyzeMeal(config: CameraConfig, request: AnalysisRequest) {
  const analysis = mealAnalysisSchema.safeParse(await send(config, '/analyze', request))
  if (!analysis.success) throw new Error(messages.incomplete)
  return analysis.data
}

export async function analyzePatterns(config: CameraConfig, request: PatternsRequest) {
  const patterns = patternsSchema.safeParse(await send(config, '/patterns', request))
  if (!patterns.success) throw new Error(messages.incomplete)
  return patterns.data
}

export async function estimateMeal(config: CameraConfig, request: EstimateRequest) {
  const estimate = mealAnalysisSchema.safeParse(await send(config, '/estimate', request))
  if (!estimate.success) throw new Error(messages.incomplete)
  return estimate.data
}

export async function suggestRecipes(config: CameraConfig, request: RecipesRequest) {
  const recipes = recipesSchema.safeParse(await send(config, '/recipes', request))
  if (!recipes.success) throw new Error(messages.incomplete)
  return recipes.data
}

export async function adviseMenu(config: CameraConfig, request: MenuRequest) {
  const menu = menuSchema.safeParse(await send(config, '/menu', request))
  if (!menu.success) throw new Error(messages.incomplete)
  return menu.data
}

export async function readPantry(config: CameraConfig, request: PantryRequest) {
  const reading = pantrySchema.safeParse(await send(config, '/pantry', request))
  if (!reading.success) throw new Error(messages.incomplete)
  return reading.data
}
