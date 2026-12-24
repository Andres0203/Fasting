// @vitest-environment node
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { createBackup, readBackup, restoreBackup } from '../apps/fasting/src/domain/backup/backup'
import { openFastingPreview } from '../apps/fasting/src/domain/fasting/preview'
import { openJournalPreview } from '../apps/fasting/src/domain/journal/preview'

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
