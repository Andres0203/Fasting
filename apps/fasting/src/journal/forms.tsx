import type { MealItem } from '../data/schemas/meal-analysis'
import { toLocalInput } from '../domain/fasting/timer'
import { activityTypes, beverageTypes, efforts, mealTypes, measureTypes, symptomLabels, symptomTypes, triggerLabels, triggerTypes, type EntryOf } from '../data/schemas/journal'
import { list, number, text, type EntryForm } from './EntryList'

export { symptomLabels, triggerLabels }

export const beverageLabels: Record<typeof beverageTypes[number], string> = {
  water: 'Agua', sparkling: 'Agua con gas', soda_sugar: 'Gaseosa azucarada', soda_zero: 'Gaseosa sin azúcar',
  juice: 'Jugo', coffee: 'Café', tea: 'Té', milk: 'Bebida con leche', sports: 'Bebida deportiva', other: 'Otra',
}
export const mealLabels: Record<typeof mealTypes[number], string> = {
  breakfast: 'Desayuno', lunch: 'Almuerzo', dinner: 'Cena', snack: 'Merienda',
}
export const measureLabels: Record<typeof measureTypes[number], string> = {
  waist: 'Cintura', hip: 'Cadera', chest: 'Pecho', arm: 'Brazo', thigh: 'Muslo',
}
const range = (from: number, to: number) => [['', 'Sin indicar'] as const,
  ...Array.from({ length: to - from + 1 }, (_, index) => [String(from + index), String(from + index)] as const)]
const optional = (value: number | string | null) => String(value ?? '')

export const beverageForm: EntryForm<'beverage'> = {
  kind: 'beverage', name: 'bebida',
  fields: [
    { name: 'type', label: 'Tipo de bebida', type: 'select', options: Object.entries(beverageLabels) },
    { name: 'volume', label: 'Volumen en ml', type: 'number' },
  ],
  blank: { type: 'water', volume: '' },
  toValues: row => ({ type: row.type, volume: String(row.volumeMl) }),
  toFields: values => ({ type: values.type, volumeMl: number(values.volume) }),
}

/** The breakdown travels inside the draft as text. */
export function mealItems(value: string | undefined): MealItem[] {
  return value ? JSON.parse(value) as MealItem[] : []
}

/** Values of a meal form filled from an estimate. */
export function estimateValues(items: MealItem[]) {
  const total = (key: 'kcalMin' | 'kcalMax') => String(items.reduce((sum, item) => sum + item[key], 0))
  return { kcalMin: total('kcalMin'), kcalMax: total('kcalMax'), items: JSON.stringify(items) }
}

export const mealForm: EntryForm<'meal'> = {
  kind: 'meal', name: 'comida',
  fields: [
    { name: 'type', label: 'Momento (opcional)', type: 'select', options: [['', 'Sin indicar'], ...Object.entries(mealLabels)] },
    { name: 'description', label: 'Qué comiste', type: 'textarea' },
    { name: 'portion', label: 'Porción o cantidad (opcional)', type: 'text' },
    { name: 'kcalMin', label: 'Calorías mínimas estimadas (opcional)', type: 'number' },
    { name: 'kcalMax', label: 'Calorías máximas estimadas (opcional)', type: 'number' },
  ],
  blank: { type: '', description: '', portion: '', kcalMin: '', kcalMax: '', items: '' },
  // Figures worked out for one text do not carry over to another.
  adjust: (name, values) => values.items && (name === 'description' || name === 'portion')
    ? { ...values, items: '', kcalMin: '', kcalMax: '' } : values,
  toValues: row => ({
    type: optional(row.type), description: row.description, portion: optional(row.portion),
    kcalMin: optional(row.kcalMin), kcalMax: optional(row.kcalMax),
    items: row.items.length ? JSON.stringify(row.items) : '',
  }),
  toFields: values => ({
    type: values.type || null, description: values.description?.trim() ?? '', portion: text(values.portion),
    kcalMin: number(values.kcalMin), kcalMax: number(values.kcalMax), items: mealItems(values.items),
  }),
}

export const weightForm: EntryForm<'weight'> = {
  kind: 'weight', name: 'peso',
  fields: [{ name: 'value', label: 'Peso en kg', type: 'number' }],
  blank: { value: '' },
  toValues: row => ({ value: String(row.value) }),
  toFields: values => ({ value: number(values.value) }),
}

export const measureForm: EntryForm<'measure'> = {
  kind: 'measure', name: 'medida',
  fields: [
    { name: 'type', label: 'Medida', type: 'select', options: Object.entries(measureLabels) },
    { name: 'value', label: 'Valor en cm', type: 'number' },
  ],
  blank: { type: 'waist', value: '' },
  toValues: row => ({ type: row.type, value: String(row.value) }),
  toFields: values => ({ type: values.type, value: number(values.value) }),
}

export function digestionSummary(row: EntryOf<'digestion'>) {
  return (
    <>
      <p className="font-medium">{row.symptoms.map(key => symptomLabels[key]).join(', ') || 'Deposición'}</p>
      <p>{[row.intensity !== null && `Intensidad ${row.intensity}/10`,
        row.durationMinutes !== null && `${row.durationMinutes} min`,
        row.bristol !== null && `Bristol ${row.bristol}`].filter(Boolean).join(' · ')}</p>
    </>
  )
}

export const moodForm: EntryForm<'mood'> = {
  kind: 'mood', name: 'hambre o ansiedad',
  fields: [
    { name: 'hunger', label: 'Hambre física (1 a 5)', type: 'select', options: range(1, 5) },
    { name: 'anxiety', label: 'Ansiedad o impulso de comer (1 a 5)', type: 'select', options: range(1, 5) },
    { name: 'emotion', label: 'Emoción (opcional)', type: 'text' },
    { name: 'context', label: 'Contexto (opcional)', type: 'text' },
    { name: 'foods', label: 'Alimentos (opcional)', type: 'text' },
    { name: 'triggers', label: 'Posibles desencadenantes', type: 'checks', options: Object.entries(triggerLabels) },
    { name: 'strategy', label: 'Qué hiciste (opcional)', type: 'text' },
    { name: 'outcome', label: 'Cómo resultó (opcional)', type: 'text' },
  ],
  blank: { hunger: '', anxiety: '', emotion: '', context: '', foods: '', triggers: '', strategy: '', outcome: '' },
  toValues: row => ({
    hunger: optional(row.hunger), anxiety: optional(row.anxiety), emotion: optional(row.emotion),
    context: optional(row.context), foods: optional(row.foods), triggers: row.triggers.join(','),
    strategy: optional(row.strategy), outcome: optional(row.outcome),
  }),
  toFields: values => ({
    hunger: number(values.hunger), anxiety: number(values.anxiety), emotion: text(values.emotion),
    context: text(values.context), foods: text(values.foods), triggers: list(values.triggers),
    strategy: text(values.strategy), outcome: text(values.outcome),
  }),
}

export const digestionForm: EntryForm<'digestion'> = {
  kind: 'digestion', name: 'digestión',
  fields: [
    { name: 'symptoms', label: 'Síntomas', type: 'checks', options: Object.entries(symptomLabels) },
    { name: 'intensity', label: 'Intensidad (0 a 10)', type: 'select', options: range(0, 10) },
    { name: 'duration', label: 'Duración en minutos (opcional)', type: 'number' },
    { name: 'bristol', label: 'Escala de Bristol (opcional)', type: 'select', options: range(1, 7) },
  ],
  blank: { symptoms: '', intensity: '', duration: '', bristol: '', mealId: '' },
  toValues: row => ({
    symptoms: row.symptoms.join(','), intensity: optional(row.intensity),
    duration: optional(row.durationMinutes), bristol: optional(row.bristol), mealId: optional(row.mealId),
  }),
  toFields: values => ({
    symptoms: list(values.symptoms), intensity: number(values.intensity),
    durationMinutes: number(values.duration), bristol: number(values.bristol), mealId: values.mealId || null,
  }),
}

export const sleepForm: EntryForm<'sleep'> = {
  kind: 'sleep', name: 'sueño', atLabel: 'Hora de despertar',
  fields: [
    { name: 'bedAt', label: 'Hora de acostarte', type: 'datetime' },
    { name: 'quality', label: 'Calidad del sueño (1 a 5)', type: 'select', options: range(1, 5) },
  ],
  blank: { bedAt: '', quality: '' },
  toValues: row => ({ bedAt: toLocalInput(row.bedAt), quality: optional(row.quality) }),
  toFields: values => {
    const bed = new Date(values.bedAt || NaN)
    return { bedAt: Number.isNaN(bed.getTime()) ? '' : bed.toISOString(), quality: number(values.quality) }
  },
}

export const activityLabels: Record<typeof activityTypes[number], string> = {
  walk: 'Caminar', run: 'Correr', bike: 'Bicicleta', strength: 'Fuerza o gimnasio', sport: 'Deporte', dance: 'Bailar',
  chores: 'Oficios o cargar equipos', other: 'Otra',
}
export const effortLabels: Record<typeof efforts[number], string> = {
  light: 'Suave (puedes cantar)', moderate: 'Media (puedes hablar)', vigorous: 'Fuerte (cuesta hablar)',
}

export const activityForm: EntryForm<'activity'> = {
  kind: 'activity', name: 'actividad',
  fields: [
    { name: 'type', label: 'Actividad', type: 'select', options: Object.entries(activityLabels) },
    { name: 'minutes', label: 'Minutos', type: 'number' },
    { name: 'effort', label: 'Intensidad', type: 'select', options: Object.entries(effortLabels) },
  ],
  blank: { type: 'walk', minutes: '', effort: 'moderate' },
  toValues: row => ({ type: row.type, minutes: String(row.minutes), effort: row.effort }),
  toFields: values => ({ type: values.type, minutes: number(values.minutes), effort: values.effort }),
}
