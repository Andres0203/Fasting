const day = new Intl.DateTimeFormat('es-CO', { weekday: 'long', day: 'numeric', month: 'short' })
/** A local calendar day (YYYY-MM-DD) in words. */
export const dayLabel = (date: string) => day.format(new Date(`${date}T12:00`))

export function PeriodTabs({ value, onChange, options }: {
  value: number; onChange: (value: number) => void; options: readonly (readonly [number, string])[]
}) {
  return (
    <div className="period-tabs" role="group" aria-label="Periodo">
      {options.map(([key, label]) => (
        <button type="button" key={key} aria-pressed={value === key} onClick={() => onChange(key)}>{label}</button>
      ))}
    </div>
  )
}
