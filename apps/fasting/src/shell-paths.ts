export const shellDestinations = ['/', '/comidas', '/progreso', '/bienestar', '/perfil'] as const
export const demoPath = '/demo'
export const profilePaths = {
  home: '/perfil',
  personal: '/perfil/datos',
  fasting: '/perfil/ayuno',
  appearance: '/perfil/apariencia',
  metrics: '/perfil/metricas',
} as const
export type ProfilePath = typeof profilePaths[keyof typeof profilePaths]
export const profileTitles: Record<ProfilePath, string> = {
  [profilePaths.home]: 'Perfil',
  [profilePaths.personal]: 'Datos personales',
  [profilePaths.fasting]: 'Ayuno y horarios',
  [profilePaths.appearance]: 'Apariencia y accesibilidad',
  [profilePaths.metrics]: 'Visibilidad de métricas',
}
export const shellPaths = [...shellDestinations, demoPath, profilePaths.personal, profilePaths.fasting, profilePaths.appearance, profilePaths.metrics]
