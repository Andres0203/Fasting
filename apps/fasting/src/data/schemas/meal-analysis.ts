import { z } from 'zod'

// Contract between the app and the analysis server. Ranges only: a photo cannot weigh food.
const kcal = z.int().min(0).max(10000)

/** One food or ingredient with its share of the portion. */
export const mealItemSchema = z.strictObject({
  name: z.string().min(1).max(120),
  portion: z.string().max(120),
  kcalMin: kcal,
  kcalMax: kcal,
}).refine(item => item.kcalMin <= item.kcalMax)

export type MealItem = z.infer<typeof mealItemSchema>

export const mealAnalysisSchema = z.strictObject({
  items: z.array(mealItemSchema).max(20),
  assumptions: z.string().max(600),
  confidence: z.enum(['low', 'medium', 'high']),
})

export type MealAnalysis = z.infer<typeof mealAnalysisSchema>

export const analysisRequestSchema = z.strictObject({
  image: z.string().startsWith('data:image/jpeg;base64,').max(2_000_000),
  detail: z.string().max(300),
})

export type AnalysisRequest = z.infer<typeof analysisRequestSchema>

export const estimateRequestSchema = z.strictObject({
  description: z.string().min(1).max(500),
  portion: z.string().max(120),
})

export type EstimateRequest = z.infer<typeof estimateRequestSchema>
