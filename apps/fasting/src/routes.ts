import { ChartNoAxesCombined, Heart, House, UserRound, Utensils } from 'lucide-react'

import { shellDestinations } from './shell-paths'

export const destinations = [
  { href: shellDestinations[0], label: 'Hoy', icon: House },
  { href: shellDestinations[1], label: 'Comidas', icon: Utensils },
  { href: shellDestinations[2], label: 'Progreso', icon: ChartNoAxesCombined },
  { href: shellDestinations[3], label: 'Bienestar', icon: Heart },
  { href: shellDestinations[4], label: 'Perfil', icon: UserRound },
] as const
