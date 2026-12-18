import { ChartNoAxesCombined, Heart, House, UserRound, Utensils } from 'lucide-react'

export const destinations = [
  { href: '/', label: 'Hoy', icon: House },
  { href: '/comidas', label: 'Comidas', icon: Utensils },
  { href: '/progreso', label: 'Progreso', icon: ChartNoAxesCombined },
  { href: '/bienestar', label: 'Bienestar', icon: Heart },
  { href: '/perfil', label: 'Perfil', icon: UserRound },
] as const

export const demoPath = '/demo'
