import type Dexie from 'dexie'
import { draftRepository } from '../repositories/drafts'
import { healthDraftSchema, healthFormKeys, kitchenDraftSchema, kitchenFormKeys } from '../schemas/drafts'
import { coreRepositories, healthRepositories, kitchenRepositories } from '../repositories/entities'
import { inspectIntegrity } from './integrity'
import type { DatabaseDefinition } from '../migrations/schema'
import { openDatabase, type IndexedDBOptions } from './open'

export const contractVersion = 1
export const supportedVersions = { core: 1, health: 1, kitchen: 1 } as const
const stores = {
  core: {
    appState: 'id', preferences: 'profileId', appearance: 'profileId',
    metricVisibility: '[profileId+metricKey],profileId', consents: '[profileId+consentKey],profileId',
    consentEvents: 'id,[profileId+occurredAt]', operations: 'id,status,updatedAt',
  },
  health: {
    profiles: 'id', goals: 'id,[profileId+status]', measurements: 'id,[profileId+type+measuredAt]',
    fastingPreferences: 'profileId', healthProfiles: 'profileId', drafts: 'id,&[profileId+formKey]',
  },
  kitchen: { dietaryPreferences: 'profileId', drafts: 'id,&[profileId+formKey]' },
}

export interface StorageOptions extends IndexedDBOptions {
  now?: () => Date
  newEventId?: () => string
}

const definitions = {
  core: { name: 'ritmo-core', versions: [{ version: 1, stores: stores.core }] },
  health: { name: 'ritmo-health', versions: [{ version: 1, stores: stores.health }] },
  kitchen: { name: 'ritmo-kitchen', versions: [{ version: 1, stores: stores.kitchen }] },
} satisfies Record<keyof typeof stores, DatabaseDefinition>

async function connect<T>(domain: keyof typeof stores, options: StorageOptions,
  repositories: (db: Dexie, options: StorageOptions, check: () => void) => T) {
  const { db, check, close } = await openDatabase(definitions[domain], supportedVersions[domain], options)
  return {
    ...repositories(db, options, check),
    checkIntegrity: () => inspectIntegrity(db, domain, check),
    close,
  }
}

export const openCore = (options: StorageOptions = {}) => connect('core', options, coreRepositories)
export const openHealth = (options: StorageOptions = {}) => connect('health', options, (db, config, check) => ({
  ...healthRepositories(db, config, check),
  drafts: draftRepository(db, config, check, healthDraftSchema, healthFormKeys),
}))
export const openKitchen = (options: StorageOptions = {}) => connect('kitchen', options, (db, config, check) => ({
  ...kitchenRepositories(db, config, check),
  drafts: draftRepository(db, config, check, kitchenDraftSchema, kitchenFormKeys),
}))
