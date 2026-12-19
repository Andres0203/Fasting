import type { DatabaseDefinition } from '../migrations/schema'

export const supportedVersions = { core: 1, health: 2, kitchen: 2 } as const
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

const operationStores = {
  operationStaging: 'operationId,profileId',
  operationReceipts: 'operationId,profileId',
}

export const definitions = {
  core: { name: 'ritmo-core', versions: [{ version: 1, stores: stores.core }] },
  health: { name: 'ritmo-health', versions: [
    { version: 1, stores: stores.health },
    { version: 2, stores: { ...stores.health, ...operationStores } },
  ] },
  kitchen: { name: 'ritmo-kitchen', versions: [
    { version: 1, stores: stores.kitchen },
    { version: 2, stores: { ...stores.kitchen, ...operationStores } },
  ] },
} satisfies Record<keyof typeof supportedVersions, DatabaseDefinition>
