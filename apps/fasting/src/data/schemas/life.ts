import { z } from 'zod'
import { civilDateSchema, editableMetadata, utcInstantSchema, uuidSchema } from './primitives'

// Ritmo Life. Experience is never stored: it is worked out from the records that already exist.
// Only what cannot be derived lives here: choices, pauses, reflections and what was already unlocked.
export const lifeSettingsId = '7c0e2a51-5d4b-4c58-9d55-2f6a1f0b9a03'
export const personalities = ['calm', 'playful', 'direct', 'minimal'] as const
export const characterIds = ['capybara'] as const
export const accessories = ['none', 'leaf', 'scarf', 'flower', 'glasses', 'hat'] as const
export const scenes = ['day', 'sunset', 'night'] as const
export const pauseReasons = ['rest', 'special'] as const

const common = { id: uuidSchema, ...editableMetadata }

export const lifeRecordSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    ...common, kind: z.literal('settings'), enabled: z.boolean(), animations: z.boolean(),
    personality: z.enum(personalities), character: z.enum(characterIds), accessory: z.enum(accessories),
    weeklyGoal: z.int().min(1).max(7),
    /** Absent in settings saved before the garden existed. */
    scene: z.enum(scenes).default('day'),
    /** After a restart only records created from this instant count. */
    since: utcInstantSchema.nullable(),
  }),
  z.strictObject({ ...common, kind: z.literal('pause'), date: civilDateSchema, reason: z.enum(pauseReasons) }),
  z.strictObject({ ...common, kind: z.literal('reflection'), week: civilDateSchema, wentWell: z.string().max(600), next: z.string().max(600) }),
  z.strictObject({ ...common, kind: z.literal('unlock'), key: z.string().min(1).max(40) }),
  /** The person asked for fewer messages of one kind. */
  z.strictObject({ ...common, kind: z.literal('quiet'), topic: z.string().min(1).max(40), date: civilDateSchema }),
])

export type LifeRecord = z.infer<typeof lifeRecordSchema>
export type LifeOf<K extends LifeRecord['kind']> = Extract<LifeRecord, { kind: K }>
export type LifeSettings = LifeOf<'settings'>
export type SettingsFields = Omit<LifeSettings, 'id' | 'revision' | 'createdAt' | 'updatedAt' | 'kind'>
export type Personality = typeof personalities[number]
export type Accessory = typeof accessories[number]
export type Scene = typeof scenes[number]

export const defaultSettings: SettingsFields = {
  enabled: true, animations: true, personality: 'calm', character: 'capybara', accessory: 'none', weeklyGoal: 4, scene: 'day', since: null,
}
