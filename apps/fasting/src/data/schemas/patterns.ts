import { z } from 'zod'
import { civilDateSchema, localTimeSchema } from './primitives'

// Contract between the app and the analysis server. Only what the person was told is sent:
// no name, weight, portions, calories or free notes.
const hours = z.number().min(0).max(1000).nullable()
const level = z.int().min(1).max(5).nullable()

export const patternsRequestSchema = z.strictObject({
  days: z.array(z.strictObject({
    date: civilDateSchema,
    fastHours: hours,
    meals: z.array(z.strictObject({ time: localTimeSchema, description: z.string().max(160) })).max(8),
    drinksMl: z.int().min(0).max(100000),
    sleepHours: hours,
    bedTime: localTimeSchema.nullable(),
    wakeTime: localTimeSchema.nullable(),
    symptoms: z.array(z.string().max(20)).max(10),
    hunger: level,
    anxiety: level,
  })).min(1).max(30),
})

export type PatternsRequest = z.infer<typeof patternsRequestSchema>

export const patternsSchema = z.strictObject({
  patterns: z.array(z.strictObject({
    title: z.string().min(1).max(120),
    detail: z.string().min(1).max(600),
  })).max(6),
  limits: z.string().max(600),
})

export type Patterns = z.infer<typeof patternsSchema>
