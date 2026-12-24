import { useEffect, useState } from 'react'
import type { MetricKey } from '../data/schemas/enums'
import type { AppearancePreference } from '../data/schemas/preferences'
import { defaultAppearance, defaultMetricVisible, openProfilePreview, type ProfilePreview } from '../domain/profile/preview'

export type ApplyAppearance = (value: Pick<AppearancePreference, 'theme' | 'motion' | 'transparency'>) => void

/**
 * Applies the saved appearance and reports which figures may be shown.
 * `null` while reading; if the profile cannot be read, figures stay hidden.
 */
export function useDisplay(applyAppearance: ApplyAppearance) {
  const [visible, setVisible] = useState<((key: MetricKey) => boolean) | null>(null)
  useEffect(() => {
    let live = true
    let store: ProfilePreview | undefined
    async function refresh() {
      try {
        store ??= await openProfilePreview()
        const [metrics, appearance] = await Promise.all([store.metrics(), store.appearance()])
        if (!live) return
        applyAppearance(appearance ?? defaultAppearance)
        setVisible(() => (key: MetricKey) => !metrics.general?.metricsHidden
          && (metrics.individual.find(row => row.metricKey === key)?.visible ?? defaultMetricVisible(key)))
      } catch {
        if (live) setVisible(() => () => false)
      } finally {
        if (!live) store?.close()
      }
    }
    void refresh()
    return () => { live = false; store?.close() }
  }, [applyAppearance])
  return visible
}
