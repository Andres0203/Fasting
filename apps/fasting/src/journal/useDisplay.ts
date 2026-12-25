import { useEffect, useState } from 'react'
import type { MetricKey } from '../data/schemas/enums'
import type { AppearancePreference } from '../data/schemas/preferences'
import type { Body } from '../domain/energy/balance'
import { localDay } from '../domain/journal/summary'
import { completedCivilYears } from '../domain/profile/civil-age'
import { defaultAppearance, defaultMetricVisible, openProfilePreview, type ProfilePreview } from '../domain/profile/preview'

export type ApplyAppearance = (value: Pick<AppearancePreference, 'theme' | 'motion' | 'transparency'>) => void

/**
 * Applies the saved appearance and reports which figures may be shown.
 * `null` while reading; if the profile cannot be read, figures stay hidden.
 * Also exposes the declared sex, which only selects the hydration reference.
 */
export function useDisplay(applyAppearance: ApplyAppearance) {
  const [display, setDisplay] = useState<{ visible: (key: MetricKey) => boolean; sex: 'male' | 'female' | null; goalKg: number | null; body: Body } | null>(null)
  useEffect(() => {
    let live = true
    let store: ProfilePreview | undefined
    async function refresh() {
      try {
        store ??= await openProfilePreview()
        const [metrics, appearance, profile, goalKg] = await Promise.all([store.metrics(), store.appearance(), store.profile(), store.goalKg()])
        if (!live) return
        applyAppearance(appearance ?? defaultAppearance)
        const today = localDay(new Date().toISOString())
        // A written age ages with the years since it was written.
        const age = !profile ? null : profile.birthDate ? completedCivilYears(profile.birthDate, today)
          : profile.ageYears !== null ? profile.ageYears + completedCivilYears(profile.ageRecordedAt!, today) : null
        setDisplay({
          body: { sex: profile?.sexForCalculations ?? null, heightCm: profile?.heightCm ?? null, age },
          sex: profile?.sexForCalculations ?? null,
          goalKg,
          visible: (key: MetricKey) => !metrics.general?.metricsHidden
            && (metrics.individual.find(row => row.metricKey === key)?.visible ?? defaultMetricVisible(key)),
        })
      } catch {
        if (live) setDisplay({ sex: null, goalKg: null, body: { sex: null, heightCm: null, age: null }, visible: () => false })
      } finally {
        if (!live) store?.close()
      }
    }
    void refresh()
    return () => { live = false; store?.close() }
  }, [applyAppearance])
  return display
}
