// @vitest-environment node
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { openProfilePreview } from '../apps/fasting/src/domain/profile/preview'

let factory: IDBFactory

beforeEach(() => {
  factory = new IDBFactory()
  vi.stubGlobal('indexedDB', factory)
  vi.stubGlobal('IDBKeyRange', IDBKeyRange)
})
afterEach(() => vi.unstubAllGlobals())

it('crea solo la muestra explícita y conserva el perfil con guardado local', async () => {
  const first = await openProfilePreview()
  let profile
  try {
    expect(await first.profile()).toBeNull()
    const started = await first.startSample()
    expect(await first.startSample()).toEqual(started)
    const editor = await first.editor('personal_profile')
    editor.edit({ displayName: 'Ejemplo mineral', heightCm: 170.5 })
    await editor.save()
    profile = await first.profile()
    expect(profile).toMatchObject({ displayName: 'Ejemplo mineral', heightCm: 170.5, revision: 2 })
    expect((await first.editor('personal_profile')).recovered).toBeNull()
  } finally {
    first.close()
  }
  const reopened = await openProfilePreview()
  try {
    expect(await reopened.profile()).toEqual(profile)
    expect((await factory.databases()).map(({ name, version }) => [name, version]).sort()).toEqual([
      ['ritmo-preview-profile-core', 10], ['ritmo-preview-profile-health', 20],
    ])
  } finally {
    reopened.close()
  }
})

it('revierte un cambio definitivo cuando la revisión del borrador ya cambió', async () => {
  const first = await openProfilePreview()
  const second = await openProfilePreview()
  try {
    const started = await first.startSample()
    const editor = await first.editor('personal_profile')
    editor.edit({ displayName: 'Original ficticio' })
    // Persist through the real draft session and recover in two separate editors.
    const background = new EventTarget()
    Object.assign(background, { visibilityState: 'hidden' })
    const unbind = editor.bindBackground(background as Document)
    background.dispatchEvent(new Event('visibilitychange'))
    await vi.waitFor(async () => expect((await second.editor('personal_profile')).recovered).toMatchObject({ displayName: 'Original ficticio' }))
    unbind()

    const a = await first.editor('personal_profile')
    const b = await second.editor('personal_profile')
    b.edit({ displayName: 'Otro borrador ficticio' })
    const stop = b.bindBackground(background as Document)
    background.dispatchEvent(new Event('visibilitychange'))
    await vi.waitFor(async () => expect((await first.editor('personal_profile')).recovered).toMatchObject({ displayName: 'Otro borrador ficticio' }))
    stop()
    await expect(a.save()).rejects.toMatchObject({ code: 'CONFLICT' })
    expect(await first.profile()).toEqual(started)
    expect((await first.editor('personal_profile')).recovered).toMatchObject({ displayName: 'Otro borrador ficticio' })
  } finally {
    first.close()
    second.close()
  }
})

it('conserva un borrador de ayuno incompleto si falla la validación definitiva', async () => {
  const preview = await openProfilePreview()
  try {
    await preview.startSample()
    const editor = await preview.editor('fasting_preferences')
    editor.edit({ mode: 'habitual', fastingMinutes: 840, timezone: 'America/Bogota' })
    await expect(editor.save()).rejects.toMatchObject({ code: 'VALIDATION_ERROR' })
    const recovered = await preview.editor('fasting_preferences')
    expect(recovered.fasting).toBeNull()
    expect(recovered.recovered).toMatchObject({ mode: 'habitual', fastingMinutes: 840 })
    await recovered.discard()
    expect((await preview.editor('fasting_preferences')).recovered).toBeNull()
  } finally {
    preview.close()
  }
})
