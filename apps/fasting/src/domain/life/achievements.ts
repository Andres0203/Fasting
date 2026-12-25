/** Milestones of habits, never of weight or of eating less. */
export const achievements = [
  { id: 'first-meal', title: 'Primer plato', detail: 'Registraste tu primera comida.', stat: 'meals', need: 1 },
  { id: 'meals-30', title: 'Buena memoria', detail: '30 comidas registradas.', stat: 'meals', need: 30 },
  { id: 'first-plan', title: 'Con antelación', detail: 'Planificaste una comida.', stat: 'plans', need: 1 },
  { id: 'plans-20', title: 'Semana pensada', detail: '20 comidas planificadas.', stat: 'plans', need: 20 },
  { id: 'water-5', title: 'Buen caudal', detail: '5 días con tu meta de líquidos.', stat: 'hydrationDays', need: 5 },
  { id: 'move-5', title: 'En movimiento', detail: '5 días con actividad.', stat: 'activityDays', need: 5 },
  { id: 'weeks-4', title: 'A tu ritmo', detail: '4 semanas cumpliendo tu propia meta.', stat: 'weeksMet', need: 4 },
  { id: 'comeback', title: 'De vuelta', detail: 'Retomaste después de una pausa.', stat: 'comebacks', need: 1 },
  { id: 'reflect', title: 'Mirada atrás', detail: 'Completaste una reflexión semanal.', stat: 'reflections', need: 1 },
  { id: 'days-60', title: 'Raíces', detail: '60 días con algún registro.', stat: 'activeDays', need: 60 },
] as const
