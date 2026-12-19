import type Dexie from 'dexie'
import { draftRepository } from '../repositories/drafts'
import { healthDraftSchema, healthFormKeys, kitchenDraftSchema, kitchenFormKeys } from '../schemas/drafts'
import { coreRepositories, healthRepositories, kitchenRepositories } from '../repositories/entities'
import { inspectIntegrity } from './integrity'
import { definitions, supportedVersions } from './definitions'
import { openDatabase, type IndexedDBOptions } from './open'

export const contractVersion = 1
export { supportedVersions } from './definitions'

export interface StorageOptions extends IndexedDBOptions {
  now?: () => Date
  newEventId?: () => string
}

async function connect<T>(domain: keyof typeof definitions, options: StorageOptions,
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
