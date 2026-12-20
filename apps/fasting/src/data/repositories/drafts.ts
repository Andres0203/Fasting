import type Dexie from 'dexie'
import type { z } from 'zod'
import type { StorageOptions } from '../databases/local'
import { DomainError } from '../errors/domain-error'
import { storageError } from '../errors/storage-error'
import { nextRevision, revisionSchema, uuidSchema, validate } from '../schemas/primitives'
import { decodeDraft, type Draft, type DraftFormKey, type DraftInput } from '../schemas/drafts'

export type DraftRevision = Pick<Draft, 'id' | 'revision'>
type DraftData = Draft | DraftInput
type RecordKind = 'profile' | 'measurement' | 'goal' | 'fasting' | 'health' | 'routine' | 'dietary'

export function baseReferences(draft: DraftData) {
  const refs: { kind: RecordKind; id: string; revision: number | null }[] = [
    { kind: 'profile', id: draft.profileId, revision: draft.baseRevisions.profile },
  ]
  switch (draft.formKey) {
    case 'personal_profile':
      if (draft.baseRevisions.measurement) refs.push({ kind: 'measurement', ...draft.baseRevisions.measurement })
      break
    case 'goals':
      for (const [id, revision] of Object.entries(draft.baseRevisions.goals)) refs.push({ kind: 'goal', id, revision })
      break
    default: {
      const kinds = {
        fasting_preferences: 'fasting', health_profile: 'health',
        routine_preferences: 'routine', dietary_preferences: 'dietary',
      } as const
      refs.push({ kind: kinds[draft.formKey], id: draft.profileId, revision: draft.baseRevisions.record })
    }
  }
  return refs
}

function assertSameBase(original: Draft, next: Draft) {
  const revisions = new Map(baseReferences(original).map(ref => [ref.kind + '/' + ref.id, ref.revision]))
  for (const ref of baseReferences(next)) {
    const previous = revisions.get(ref.kind + '/' + ref.id)
    if (previous !== undefined && previous !== ref.revision) throw new DomainError('CONFLICT')
  }
}

export function draftRepository<D extends Draft>(
  db: Dexie, options: StorageOptions, check: () => void, schema: z.ZodType<D>,
  formKeys: z.ZodType<D['formKey']>,
) {
  const table = db.table<unknown, string>('drafts')
  const timestamp = () => (options.now?.() ?? new Date()).toISOString()
  const read = async (profileId: string, formKey: D['formKey']) => {
    const key = [validate(uuidSchema, profileId), validate(formKeys, formKey)]
    const row = await table.where('[profileId+formKey]').equals(key).first()
    return row === undefined ? null : decodeDraft(schema, row)
  }
  async function run<T>(operation: () => Promise<T>) {
    try {
      check()
      return await operation()
    } catch (error) {
      throw storageError(error, 'TRANSACTION_FAILED')
    }
  }
  async function expectedDraft(profileId: string, formKey: D['formKey'], expected: DraftRevision) {
    const id = validate(uuidSchema, expected.id)
    const revision = validate(revisionSchema, expected.revision)
    const current = await read(profileId, formKey)
    if (!current || current.id !== id || current.revision !== revision) throw new DomainError('CONFLICT')
    return current
  }

  return {
    get<K extends D['formKey']>(profileId: string, formKey: K) {
      // The unique compound index binds the decoded record to the requested literal.
      return run(async () => await read(profileId, formKey) as Extract<D, { formKey: K }> | null)
    },
    create: (input: DraftInput<D['formKey']>) => run(async () => {
      const at = timestamp()
      const record = decodeDraft(schema, { ...input, schemaVersion: 1, revision: 1, createdAt: at, updatedAt: at })
      await table.add(record)
      return record
    }),
    update: (expected: DraftRevision, input: DraftInput<D['formKey']>) => run(() =>
      db.transaction('rw', table, async () => {
        const current = await expectedDraft(input.profileId, input.formKey, expected)
        if (input.id !== current.id) throw new DomainError('VALIDATION_ERROR')
        const record = decodeDraft(schema, {
          ...input, schemaVersion: 1, createdAt: current.createdAt, updatedAt: timestamp(),
          revision: nextRevision(expected.revision, current.revision),
        })
        assertSameBase(current, record)
        await table.put(record)
        return record
      })),
    discard: (profileId: string, formKey: D['formKey'], expected: DraftRevision) => run(() =>
      db.transaction('rw', table, async () => {
        const current = await expectedDraft(profileId, formKey, expected)
        await table.delete(current.id)
      })),
    onboardingProfileIds: () => run(async () => {
      const ids = new Set<string>()
      await table.each(row => {
        const result = schema.safeParse(row)
        if (result.success && result.data.baseRevisions.profile === null) ids.add(result.data.profileId)
      })
      return [...ids]
    }),
  }
}

export interface DraftSessionRepository<K extends DraftFormKey> {
  get(profileId: string, formKey: K): Promise<Draft | null>
  create(input: DraftInput<K>): Promise<Draft>
  update(expected: DraftRevision, input: DraftInput<K>): Promise<Draft>
  discard(profileId: string, formKey: K, expected: DraftRevision): Promise<void>
}
