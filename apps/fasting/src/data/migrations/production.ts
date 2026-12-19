import { definitions, supportedVersions } from '../databases/definitions'
import { migrateDatabase } from './migrate'

export const migrateHealth = (factory?: IDBFactory) =>
  migrateDatabase(definitions.health, supportedVersions.health, factory)

export const migrateKitchen = (factory?: IDBFactory) =>
  migrateDatabase(definitions.kitchen, supportedVersions.kitchen, factory)
