import { describe, expect, expectTypeOf, it } from 'vitest'
import { DomainError, errorCodes } from '../apps/fasting/src/data/errors/domain-error'
import {
  appStateSchema, appearancePreferenceSchema, civilDateSchema, consentEventSchema, consentSchema,
  createProfileSchema, dietaryPreferenceSchema, fastingPreferenceSchema, goalSchema, goalTypeSchema,
  healthProfileSchema, initialAppState, initialAppearance, initialConsents, initialStreakVisibility,
  localTimeSchema, measurementSchema, metricVisibilitySchema, nextRevision, preferencesSchema,
  timezoneSchema, utcInstantSchema, uuidSchema, validate, type AppState, type Goal, type Profile,
} from '../apps/fasting/src/data/schemas'
import { describeFastingWindow } from '../apps/fasting/src/domain/fasting/window'

const id = '11111111-1111-4111-8111-111111111111'
const profileId = '22222222-2222-4222-a222-222222222222'
const at = '2026-02-28T12:00:00Z'
const metadata = { createdAt: at, updatedAt: at, revision: 1 }
const profile = {
  id: profileId, displayName: null, birthDate: null, ageYears: null, ageRecordedAt: null,
  sexForCalculations: null, heightCm: null, activityLevel: null, timezone: 'America/Bogota',
  ...metadata,
}
const profileSchema = createProfileSchema(() => new Date('2026-03-01T01:00:00Z'))

describe('primitivas', () => {
  it('verifica versión y variante del UUID', () => {
    expect(uuidSchema.parse(id)).toBe(id)
    for (const value of ['no-uuid', '11111111-1111-7111-8111-111111111111', '11111111-1111-4111-7111-111111111111']) {
      expect(uuidSchema.safeParse(value).success).toBe(false)
    }
  })

  it.each(['2025-02-29', '1900-02-29', '2026-04-31', '2026-00-01', '2026-02-30', '2026-2-01'])(
    'rechaza la fecha civil %s',
    (value) => expect(civilDateSchema.safeParse(value).success).toBe(false),
  )

  it('distingue fecha civil, UTC y hora local', () => {
    expect(civilDateSchema.parse('2000-02-29')).toBe('2000-02-29')
    expect(utcInstantSchema.parse('2024-02-29T00:00:00.123Z')).toBe('2024-02-29T00:00:00.123Z')
    for (const value of ['2025-02-29T00:00:00Z', '2026-04-31T00:00:00Z', '2026-02-28T24:00:00Z',
      '2026-02-28T00:00:00+00:00', '2026-02-28T00:00:00', '2026-02-28']) {
      expect(utcInstantSchema.safeParse(value).success).toBe(false)
    }
    expect(localTimeSchema.parse('00:00')).toBe('00:00')
    expect(localTimeSchema.parse('23:59')).toBe('23:59')
    for (const value of ['24:00', '01:60', '1:00', '12:00:00']) {
      expect(localTimeSchema.safeParse(value).success).toBe(false)
    }
  })

  it('reconoce nombres IANA sin aceptar offsets numéricos', () => {
    for (const value of ['America/Bogota', 'UTC', 'Etc/GMT+5']) {
      expect(timezoneSchema.parse(value)).toBe(value)
    }
    for (const value of ['Mars/Olympus', '+05:00', 'America/Bogota ', '']) {
      expect(timezoneSchema.safeParse(value).success).toBe(false)
    }
  })
})

describe('contratos de salud', () => {
  it('admite fecha, edad declarada o ausencia de ambas sin exigir datos adicionales', () => {
    expect(profileSchema.parse(profile)).toEqual(profile)
    expect(profileSchema.parse({ ...profile, ageYears: 25, ageRecordedAt: '2026-02-28' }).birthDate).toBeNull()
    expect(profileSchema.parse({ ...profile, birthDate: '2000-02-29' }).ageYears).toBeNull()
    expect(profileSchema.parse({
      ...profile, birthDate: '2000-02-29', ageYears: 25, ageRecordedAt: '2026-02-28',
    }).ageYears).toBe(25)
  })

  it.each(['male', 'female', null] as const)('conserva sexo para estimaciones %s sin inferirlo', (value) => {
    expect(profileSchema.parse({ ...profile, sexForCalculations: value }).sexForCalculations).toBe(value)
    expectTypeOf<Profile['sexForCalculations']>().toEqualTypeOf<'male' | 'female' | null>()
  })

  it.each([undefined, '', 'Male', 'other', false, 0])('rechaza sexo ausente o no declarado con el literal %s', (value) => {
    expect(profileSchema.safeParse({ ...profile, sexForCalculations: value }).success).toBe(false)
  })

  it('rechaza nacimientos futuros en la zona del perfil, edades contradictorias y campos ajenos', () => {
    for (const patch of [
      { birthDate: '2026-03-01' }, { birthDate: '1900-02-29' }, { ageYears: 18 },
      { ageRecordedAt: '2026-02-28' }, { ageYears: -1, ageRecordedAt: '2026-02-28' },
      { ageYears: 18.5, ageRecordedAt: '2026-02-28' },
      { ageYears: 18, ageRecordedAt: '2026-03-01' },
      { birthDate: '2000-02-29', ageYears: 26, ageRecordedAt: '2026-02-28' },
      { birthDate: '2000-02-29', ageYears: 0, ageRecordedAt: '2000-02-28' },
      { displayName: 'a'.repeat(81) }, { heightCm: 0 }, { heightCm: Infinity },
      { timezone: 'Invalid/Zone' }, { weight: 1 }, { sexForCalculations: 'not_approved' },
    ]) expect(profileSchema.safeParse({ ...profile, ...patch }).success).toBe(false)
    expect(profileSchema.parse({ ...profile, displayName: 'a'.repeat(80), heightCm: 180.5 }).heightCm).toBe(180.5)
    expect(profileSchema.parse({ ...profile, timezone: 'UTC', birthDate: '2026-03-01' }).birthDate).toBe('2026-03-01')
  })

  it('valida peso positivo finito en kg y origen manual', () => {
    const measurement = { id, profileId, type: 'weight', value: 82.1, unit: 'kg', measuredAt: at, source: 'manual', ...metadata }
    expect(measurementSchema.parse(measurement).value).toBe(82.1)
    for (const value of [Infinity, -Infinity, NaN, 0, -1, '82.1']) {
      expect(measurementSchema.safeParse({ ...measurement, value }).success).toBe(false)
    }
    for (const patch of [{ type: 'height' }, { unit: 'lb' }, { source: 'remote' }, { measuredAt: '2026-02-28' }]) {
      expect(measurementSchema.safeParse({ ...measurement, ...patch }).success).toBe(false)
    }
  })

  const goal = { id, profileId, priority: 1, status: 'active', targetValue: null, targetUnit: null, targetDate: null, ...metadata }

  it('admite los ocho objetivos cualitativos sin metas automáticas', () => {
    expect(goalTypeSchema.options).toHaveLength(8)
    for (const type of goalTypeSchema.options) {
      expect(goalSchema.parse({ ...goal, type })).toEqual({ ...goal, type })
    }
    for (const patch of [{ type: 'lose_weight' }, { priority: 1.5 }, { targetDate: '2026-02-29' }]) {
      expect(goalSchema.safeParse({ ...goal, type: 'maintain_weight', ...patch }).success).toBe(false)
    }
  })

  it.each([Number.MIN_VALUE, 78.25, Number.MAX_VALUE])('admite %s kg únicamente para reduce_fat', (value) => {
    const input = { ...goal, type: 'reduce_fat', targetValue: value, targetUnit: 'kg' }
    expect(goalSchema.parse(input)).toEqual(input)
    for (const type of goalTypeSchema.exclude(['reduce_fat']).options) {
      expect(goalSchema.safeParse({ ...input, type }).success).toBe(false)
    }
    expectTypeOf<Extract<Goal, { targetUnit: 'kg' }>['type']>().toEqualTypeOf<'reduce_fat'>()
  })

  it.each([0, -1, Infinity, -Infinity, NaN, '80'])('rechaza un objetivo de %s kg inválido', (value) => {
    expect(goalSchema.safeParse({ ...goal, type: 'reduce_fat', targetValue: value, targetUnit: 'kg' }).success)
      .toBe(false)
  })

  it('exige el par completo y una unidad exacta', () => {
    for (const patch of [
      { targetValue: 80 }, { targetUnit: 'kg' }, { targetValue: 80, targetUnit: 'lb' },
      { targetValue: undefined }, { targetUnit: undefined },
    ]) expect(goalSchema.safeParse({ ...goal, type: 'reduce_fat', ...patch }).success).toBe(false)
  })

  it('separa listas no declaradas, vacías y con elementos y aplica límites técnicos', () => {
    const health = {
      profileId, reportedConditions: null, reportedMedications: [], digestiveTriggers: ['Ejemplo'],
      digestiveSymptoms: null, eatingDifficulties: null, physicalLimitations: null,
      usualHungerPeriods: ['early_morning'], hungerFrequency: 'occasional', sleepQuality: 5,
      notes: 'a'.repeat(4000), ...metadata,
    }
    expect(healthProfileSchema.parse(health)).toEqual(health)
    for (const patch of [
      { reportedConditions: undefined }, { physicalLimitations: ['a'.repeat(121)] },
      { sleepQuality: 0 }, { sleepQuality: 6 }, { sleepQuality: 2.2 },
      { notes: 'a'.repeat(4001) }, { hungerFrequency: 'never' }, { usualHungerPeriods: ['midnight'] },
    ]) expect(healthProfileSchema.safeParse({ ...health, ...patch }).success).toBe(false)
    expect(healthProfileSchema.parse({ ...health, sleepQuality: 1, reportedConditions: ['a'.repeat(120)] }).sleepQuality).toBe(1)
  })
})

describe('plan de ayuno', () => {
  const fields = { profileId, timezone: 'America/Bogota', ...metadata }

  it.each([600, 630, 720, 840, 960])('acepta %i minutos sin hora fija en flexible', (fastingMinutes) => {
    const plan = fastingPreferenceSchema.parse({ ...fields, mode: 'flexible', fastingMinutes, usualStartTime: null })
    expect(describeFastingWindow(plan)).toEqual({ eatingMinutes: 1440 - fastingMinutes, usualEnd: null })
  })

  it.each([599, 601, 960.5, 990, Infinity, NaN, null])('rechaza duración %s fuera del contrato', (fastingMinutes) => {
    expect(fastingPreferenceSchema.safeParse({ ...fields, mode: 'flexible', fastingMinutes, usualStartTime: null }).success).toBe(false)
  })

  it('calcula fin habitual en el mismo día, a medianoche y al día siguiente', () => {
    for (const [start, end, nextDay] of [
      ['00:00', '10:00', false], ['14:00', '00:00', true], ['23:59', '09:59', true],
    ] as const) {
      const plan = fastingPreferenceSchema.parse({
        ...fields, mode: 'habitual', fastingMinutes: 600, usualStartTime: start,
      })
      expect(describeFastingWindow(plan)).toEqual({ eatingMinutes: 840, usualEnd: { time: end, nextDay } })
    }
  })

  it('vincula el modo con la presencia de hora y duración', () => {
    const disabled = { ...fields, mode: 'disabled', fastingMinutes: null, usualStartTime: null }
    expect(describeFastingWindow(fastingPreferenceSchema.parse(disabled))).toBeNull()
    for (const patch of [
      { fastingMinutes: 720 }, { usualStartTime: '00:00' }, { mode: 'habitual', fastingMinutes: 720 },
      { mode: 'habitual', fastingMinutes: 720, usualStartTime: '24:00' },
      { mode: 'flexible', fastingMinutes: 720, usualStartTime: '00:00' },
    ]) expect(fastingPreferenceSchema.safeParse({ ...disabled, ...patch }).success).toBe(false)
  })
})

describe('preferencias, estado y consentimiento', () => {
  it('mantiene control general y ajuste individual independientes', () => {
    const preferences = { profileId, routineType: 'combined', usualSleepTime: '23:20', usualWakeTime: '00:00',
      usualMealCount: 2, metricsHidden: true, ...metadata }
    expect(preferencesSchema.parse(preferences)).toEqual(preferences)
    expect(preferencesSchema.safeParse({ ...preferences, metricsHidden: 'true' }).success).toBe(false)
    expect(appearancePreferenceSchema.parse({ profileId, ...initialAppearance, ...metadata }).theme).toBe('auto')
    expect(appearancePreferenceSchema.safeParse({ profileId, ...initialAppearance, motion: 'always', ...metadata }).success).toBe(false)
    expect(metricVisibilitySchema.parse({ profileId, ...initialStreakVisibility, ...metadata }).visible).toBe(false)
    expect(metricVisibilitySchema.safeParse({ profileId, metricKey: 'unknown', visible: false, ...metadata }).success).toBe(false)
  })

  it('valida las preferencias culinarias y conserva alergias e intolerancias diferenciadas', () => {
    const diet = { profileId, dietType: 'custom', customDietDescription: null, preferredFoods: [],
      dislikedFoods: null, excludedFoods: null, allergies: [], intolerances: null,
      carbohydratePreference: 'no_preference', cookingPreference: 'simple', budgetPreference: 'flexible',
      maxPreparationMinutes: 30, ...metadata }
    expect(dietaryPreferenceSchema.parse(diet)).toEqual(diet)
    expect(dietaryPreferenceSchema.parse({ ...diet, customDietDescription: 'Variante de prueba' }).dietType).toBe('custom')
    for (const patch of [
      { dietType: 'unknown' },
      { carbohydratePreference: 'none' }, { maxPreparationMinutes: -1 }, { maxPreparationMinutes: 1.5 },
    ]) expect(dietaryPreferenceSchema.safeParse({ ...diet, ...patch }).success).toBe(false)
  })

  const appState = { ...initialAppState, onboardingVersion: 1, ...metadata }

  it('valida el singleton y exige un paso nulo fuera del estado en curso', () => {
    expect(appStateSchema.parse(appState).activeProfileId).toBeNull()
    for (const onboardingStatus of ['not_started', 'completed']) {
      expect(appStateSchema.parse({ ...appState, onboardingStatus }).onboardingStep).toBeNull()
      for (const onboardingStep of [1, 2, 3, 4, undefined]) {
        expect(appStateSchema.safeParse({ ...appState, onboardingStatus, onboardingStep }).success).toBe(false)
      }
    }
    for (const patch of [{ id }, { onboardingVersion: 0 }, { activeProfileId: 'unknown' }]) {
      expect(appStateSchema.safeParse({ ...appState, ...patch }).success).toBe(false)
    }
  })

  it.each([1, 2, 3, 4])('conserva el paso %s y la versión al revalidar el estado en curso', (onboardingStep) => {
    const interrupted = { ...appState, onboardingStatus: 'in_progress', onboardingStep, onboardingVersion: 2 }
    expect(appStateSchema.parse(JSON.parse(JSON.stringify(interrupted)))).toEqual(interrupted)
    expectTypeOf<Extract<AppState, { onboardingStatus: 'in_progress' }>['onboardingStep']>()
      .toEqualTypeOf<1 | 2 | 3 | 4>()
  })

  it.each([null, undefined, 0, -1, 5, 1.5, '2', NaN, Infinity])('rechaza el paso %s en curso', (onboardingStep) => {
    expect(appStateSchema.safeParse({ ...appState, onboardingStatus: 'in_progress', onboardingStep }).success)
      .toBe(false)
  })

  it('crea exactamente diez consentimientos explícitamente desactivados y valida sus eventos', () => {
    const all = initialConsents(profileId, '1', at)
    expect(all.map(({ consentKey }) => consentKey)).toEqual([
      'sync.health', 'sync.kitchen', 'backup.health', 'backup.kitchen', 'ai.culinary', 'ai.digestive',
      'photos.meals', 'photos.recipes', 'photos.receipts', 'photos.progress',
    ])
    expect(all.every(({ enabled, revision }) => !enabled && revision === 1)).toBe(true)
    for (const patch of [{ enabled: 'false' }, { enabled: undefined }, { consentKey: 'sync.all' }, { policyVersion: ' ' }]) {
      expect(consentSchema.safeParse({ ...all[0], ...patch }).success).toBe(false)
    }
    const event = { id, profileId, consentKey: 'sync.health', previousValue: true, newValue: false,
      policyVersion: '1', occurredAt: at }
    expect(consentEventSchema.parse(event).newValue).toBe(false)
    expect(consentEventSchema.safeParse({ ...event, previousValue: 1 }).success).toBe(false)
    expect(consentEventSchema.safeParse({ ...event, occurredAt: '2026-02-28' }).success).toBe(false)
  })
})

describe('errores y concurrencia', () => {
  it('comprueba revisión y rechaza desbordamientos sin sustituir datos', () => {
    expect(nextRevision(1, 1)).toBe(2)
    expect(() => nextRevision(1, 2)).toThrow(DomainError)
    expect(() => nextRevision(1, 2)).toThrow(expect.objectContaining({ code: 'CONFLICT' }))
    for (const revision of [0, -1, 1.5, Infinity, Number.MAX_SAFE_INTEGER]) {
      expect(() => nextRevision(revision, revision)).toThrow(expect.objectContaining({ code: 'VALIDATION_ERROR' }))
    }
  })

  it('expone códigos aprobados sin conservar payload, claves desconocidas ni causas', () => {
    expect(errorCodes).toHaveLength(10)
    const marker = 'SENTINELA_SINTETICA'
    try {
      validate(profileSchema, { ...profile, [marker]: marker, heightCm: marker })
      expect.unreachable('La entrada inválida no debe pasar')
    } catch (error) {
      expect(error).toBeInstanceOf(DomainError)
      expect(error).toMatchObject({ code: 'VALIDATION_ERROR' })
      expect(error).not.toHaveProperty('cause')
      expect(String(error)).not.toContain(marker)
      expect(JSON.stringify(error)).not.toContain(marker)
    }
  })
})
