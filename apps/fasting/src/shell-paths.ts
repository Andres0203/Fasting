export const appBase = import.meta.env.BASE_URL
const prefix = appBase.replace(/\/$/, '')
export const appPath = <T extends string>(path: T): T => (prefix + path) as T
export const shellDestinations = [appPath('/'), appPath('/comidas'), appPath('/progreso'), appPath('/bienestar'), appPath('/perfil')] as const
export const demoPath = appPath('/demo')
export const profilePaths = {
  home: appPath('/perfil'),
  personal: appPath('/perfil/datos'),
  fasting: appPath('/perfil/ayuno'),
  appearance: appPath('/perfil/apariencia'),
  metrics: appPath('/perfil/metricas'),
  life: appPath('/perfil/vida'),
} as const
export type ProfilePath = typeof profilePaths[keyof typeof profilePaths]
export const profileTitles: Record<ProfilePath, string> = {
  [profilePaths.home]: 'Perfil',
  [profilePaths.personal]: 'Datos personales',
  [profilePaths.fasting]: 'Ayuno y horarios',
  [profilePaths.appearance]: 'Apariencia y accesibilidad',
  [profilePaths.metrics]: 'Visibilidad de métricas',
  [profilePaths.life]: 'Ritmo Life',
}
export const shellPaths = [...shellDestinations, demoPath, profilePaths.personal, profilePaths.fasting, profilePaths.appearance, profilePaths.metrics, profilePaths.life]
