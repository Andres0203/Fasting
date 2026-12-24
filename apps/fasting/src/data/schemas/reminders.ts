import { z } from 'zod'
import { localTimeSchema, timezoneSchema, utcInstantSchema } from './primitives'

// All the server keeps to send reminders: where to notify this device and when. No health records.
const pushHosts = /^(web\.push\.apple\.com|fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.notify\.windows\.com)$/

/** Only the browsers' own push services, so the server cannot be pointed anywhere else. */
export const pushEndpointSchema = z.string().max(1000).refine(value => {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && pushHosts.test(url.hostname)
  } catch {
    return false
  }
})

export const reminderSyncSchema = z.strictObject({
  endpoint: pushEndpointSchema,
  timezone: timezoneSchema,
  water: z.array(localTimeSchema).max(24),
  fastEnd: utcInstantSchema.nullable(),
})

export type ReminderSync = z.infer<typeof reminderSyncSchema>

export const reminderDeviceSchema = z.strictObject({ endpoint: pushEndpointSchema })
