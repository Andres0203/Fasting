import { z } from 'zod'
import { dietTypeSchema } from './enums'

// Contract between the app and the analysis server for a photographed restaurant menu.
export const wishes = ['meat', 'light', 'hungry', 'treat', 'vegetarian'] as const
export const menuPages = 3
export const menuPageChars = 700_000

const list = z.string().max(1000)
const names = z.array(z.string().min(1).max(80)).max(10)
const kcal = z.int().min(0).max(10000).nullable()

export const menuRequestSchema = z.strictObject({
  images: z.array(z.string().startsWith('data:image/jpeg;base64,').max(menuPageChars)).min(1).max(menuPages),
  wishes: z.array(z.enum(wishes)).max(wishes.length),
  note: z.string().max(300),
  diet: dietTypeSchema.nullable(),
  likes: list, dislikes: list, allergies: list, excluded: list,
  /** Tastes the person confirmed. */
  confirmedLikes: names, confirmedDislikes: names,
})

export type MenuRequest = z.infer<typeof menuRequestSchema>

export const verdicts = ['good', 'adjust', 'caution'] as const

export const menuSchema = z.strictObject({
  dishes: z.array(z.strictObject({
    name: z.string().min(1).max(120),
    price: z.string().max(40),
    verdict: z.enum(verdicts),
    why: z.string().max(300),
    changes: z.string().max(300),
    /** What the menu does not say and is worth asking. */
    ask: z.string().max(200),
    kcalMin: kcal,
    kcalMax: kcal,
  })).max(12),
  drink: z.string().max(200),
  note: z.string().max(400),
})

export type Menu = z.infer<typeof menuSchema>
