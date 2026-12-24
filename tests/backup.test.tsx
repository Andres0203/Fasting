// @vitest-environment node
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createBackup, mixingRisk, readBackup, restoreBackup } from '../apps/fasting/src/domain/backup/backup'
import { openFastingPreview } from '../apps/fasting/src/domain/fasting/preview'
import { openJournalPreview } from '../apps/fasting/src/domain/journal/preview'
import { openProfilePreview } from '../apps/fasting/src/domain/profile/preview'

const time = Date.parse('2026-01-10T17:00:00.000Z')
const at = new Date(time).toISOString()

/** A fresh device. */
const reset = () => vi.stubGlobal('indexedDB', new IDBFactory())
beforeEach(() => { reset(); vi.stubGlobal('IDBKeyRange', IDBKeyRange) })
afterEach(() => vi.unstubAllGlobals())

async function seed() {
  const fasting = await openFastingPreview(() => time)
  await fasting.start(960)
  fasting.close()
  const journal = await openJournalPreview(() => time)
  await journal.save({ kind: 'meal', type: 'lunch', description: 'Sopa', portion: null, kcalMin: null, kcalMax: null, at, notes: null }, null)
  await journal.setHydrationGoal(null)
  journal.close()
}

async function snapshot() {
  const fasting = await openFastingPreview(() => time)
  const journal = await openJournalPreview(() => time)
  const state = { fasting: await fasting.read(), journal: await journal.read() }
  fasting.close()
  journal.close()
  return state
}

it('copia cifrada: se recupera en un dispositivo vacío, sin duplicar al repetir', async () => {
  await seed()
  const original = await snapshot()
  const file = await createBackup('frase larga', () => time)
  expect(file).not.toContain('Sopa')
  await expect(readBackup(file, '')).rejects.toMatchObject({ reason: 'password' })
  await expect(readBackup(file, 'otra')).rejects.toMatchObject({ reason: 'wrong_password' })

  reset()
  const backup = await readBackup(file, 'frase larga')
  expect((await restoreBackup(backup, false, false)).journal.added).toBe(1)
  expect((await snapshot()).journal.entries).toHaveLength(0)
  await restoreBackup(backup, false, true)
  expect(await snapshot()).toEqual(original)
  const again = await restoreBackup(backup, true, true)
  expect([again.fasting.same, again.journal.same, again.journal.added]).toEqual([1, 1, 0])
}, 30_000)

it('conserva la versión local salvo que se pida reemplazar y no crea un segundo ayuno activo', async () => {
  await seed()
  const backup = await readBackup(await createBackup('', () => time), '')
  let journal = await openJournalPreview(() => time)
  const [meal] = (await journal.read()).entries
  await journal.save({ kind: 'meal', type: 'lunch', description: 'Arroz', portion: null, kcalMin: null, kcalMax: null, at, notes: null },
    { id: meal.id, revision: 1 })
  journal.close()
  expect((await restoreBackup(backup, false, true)).journal.kept).toBe(1)
  expect((await snapshot()).journal.entries[0]).toMatchObject({ description: 'Arroz' })
  expect((await restoreBackup(backup, true, true)).journal.replaced).toBe(1)
  expect((await snapshot()).journal.entries[0]).toMatchObject({ description: 'Sopa', revision: 3 })

  reset()
  const fasting = await openFastingPreview(() => time)
  await fasting.start(720)
  fasting.close()
  expect((await restoreBackup(backup, true, true)).fasting.rejected).toBe(1)
  expect((await snapshot()).fasting.active).toMatchObject({ targetMinutes: 720 })
})

it('rechaza archivos ajenos, alterados o con identificadores repetidos', async () => {
  await seed()
  const valid = JSON.parse(await createBackup('', () => time))
  for (const file of ['no es json', '{}', JSON.stringify({ ...valid, format: 2 }),
    JSON.stringify({ ...valid, journal: [valid.journal[0], valid.journal[0]] }),
    JSON.stringify({ ...valid, extra: true })]) {
    await expect(readBackup(file, '')).rejects.toMatchObject({ reason: 'format' })
  }
})

it('recupera el perfil y el objetivo sobre un perfil recién creado, sin pisar uno ya llenado', async () => {
  let profile = await openProfilePreview()
  await profile.startSample()
  const editor = await profile.editor('personal_profile')
  editor.edit({ displayName: 'Muestra', heightCm: 170, sexForCalculations: 'male' })
  await editor.save()
  await profile.setGoalKg(70)
  await profile.setMetricsHidden(true, null)
  profile.close()
  const file = await createBackup('', () => time)

  reset()
  profile = await openProfilePreview()
  await profile.startSample()
  profile.close()
  const backup = await readBackup(file, '')
  expect((await restoreBackup(backup, false, false)).profile).toMatchObject({ replaced: 1, added: 2 })
  await restoreBackup(backup, false, true)
  profile = await openProfilePreview()
  expect(await profile.profile()).toMatchObject({ displayName: 'Muestra', heightCm: 170 })
  expect(await profile.goalKg()).toBe(70)
  await profile.setGoalKg(65)
  profile.close()
  expect((await restoreBackup(backup, false, true)).profile).toMatchObject({ kept: 1, same: 2 })
  profile = await openProfilePreview()
  expect(await profile.goalKg()).toBe(65)
  profile.close()
}, 30_000)

it('distingue la copia propia de la de otra instalación antes de mezclar', async () => {
  const saved = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => saved.set(key, value) })
  await seed()
  const mine = await readBackup(await createBackup('', () => time), '')
  expect(mine.owner).toBeTruthy()
  expect(await mixingRisk(mine)).toBeNull()

  // Another person's installation, with records of its own.
  reset(); saved.clear(); await seed()
  expect(await mixingRisk(mine)).toBe('other')
  expect(await mixingRisk({ ...mine, owner: undefined })).toBe('unknown')

  // Moving to an empty phone needs no confirmation and keeps the same identity.
  reset(); saved.clear()
  expect(await mixingRisk(mine)).toBeNull()
  await restoreBackup(mine, false, true)
  expect((await readBackup(await createBackup('', () => time), '')).owner).toBe(mine.owner)
  expect(await mixingRisk(mine)).toBeNull()
}, 30_000)
