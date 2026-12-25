import { z } from 'zod'
import { places } from './kitchen'

// Contract between the app and the analysis server for a photo of what is at home.
export const pantryRequestSchema = z.strictObject({
  image: z.string().startsWith('data:image/jpeg;base64,').max(2_000_000),
})

export const pantrySchema = z.strictObject({
  items: z.array(z.strictObject({ name: z.string().min(1).max(80), quantity: z.string().max(40), place: z.enum(places) })).max(30),
  note: z.string().max(300),
})

export type PantryRequest = z.infer<typeof pantryRequestSchema>
export type PantryReading = z.infer<typeof pantrySchema>
