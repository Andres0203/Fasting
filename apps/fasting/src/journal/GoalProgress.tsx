const kg = new Intl.NumberFormat('es-CO', { maximumFractionDigits: 1 })

/** How far the latest weight is along the way from the first record to the goal. */
export function GoalProgress({ first, latest, goal }: { first: number; latest: number; goal: number }) {
  if (goal >= first) return null
  const done = Math.min(1, Math.max(0, (first - latest) / (first - goal)))
  const percent = Math.round(done * 100)
  return (
    <div className="space-y-2">
      <p className="hero-figure deficit">{kg.format(Math.max(0, first - latest))} <span>de {kg.format(first - goal)} kg · {percent} %</span></p>
      <div className="goal-track" role="progressbar" aria-label="Camino hacia tu peso objetivo" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
        <div style={{ width: `${percent}%` }} />
      </div>
      <p className="text-muted">{latest <= goal ? 'Llegaste a tu objetivo.'
        : done > 0 ? `Te faltan ${kg.format(latest - goal)} kg. El peso sube y baja de un día a otro; importa la tendencia.`
          : 'El peso sube y baja de un día a otro; importa la tendencia.'}</p>
    </div>
  )
}
