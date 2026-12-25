import type { Personality } from '../../data/schemas/life'
import { comebackGap } from './rules'
import type { Insight } from './insights'

/** What the companion says. All written here: no AI, no connection, nothing that pushes or scolds. */
export type Mood = 'calm' | 'happy' | 'welcome' | 'resting' | 'caring'
export type Message = { text: string; mood: Mood; insight?: Insight }

type Occasion = 'reaction' | 'welcome' | 'rest' | 'special' | 'hard-moment' | 'belly' | 'night-hunger' | 'planning' | 'week-met' | 'start' | 'daily'

const lines: Record<Personality, Record<Occasion, readonly string[]>> = {
  calm: {
    reaction: ['Quedó anotado. Gracias por cuidarte.', 'Un paso más, sin prisa.'],
    welcome: ['Qué bueno verte. Seguimos desde donde estabas.', 'Bienvenido de nuevo. Aquí no se pierde nada.'],
    rest: ['Hoy es día de descanso. También cuenta cuidarse así.'],
    special: ['Hoy tu rutina es diferente. Podemos ir a tu paso.'],
    'hard-moment': ['Parece un momento difícil. Comer cuando lo necesitas está bien.'],
    belly: ['Espero que te sientas mejor pronto. Ve con calma.'],
    'night-hunger': ['Varias noches con hambre. ¿Revisamos si las comidas anteriores te dejaron con suficiente?'],
    planning: ['Esta semana has planificado tus comidas con más frecuencia.'],
    'week-met': ['Cumpliste tu meta de la semana. Disfrútalo.'],
    start: ['Hola. Cuando registres algo, lo celebramos juntos.'],
    daily: ['Aquí estoy, a tu ritmo.', 'Lo pequeño, repetido, también es avanzar.', 'Un día a la vez.'],
  },
  playful: {
    reaction: ['¡Anotado! Me hiciste el día.', '¡Eso! Meneo de orejas.'],
    welcome: ['¡Volviste! Te guardé el puesto en la charca.', '¡Hola otra vez! Nada se perdió mientras tanto.'],
    rest: ['Modo capibara activado: descansar también se me da muy bien.'],
    special: ['Día distinto a la vista. ¡Improvisemos con calma!'],
    'hard-moment': ['Uy, día movido. Si el cuerpo pide comida, se le escucha.'],
    belly: ['La barriga pide tregua. Hoy vamos suavecito.'],
    'night-hunger': ['El hambre ha salido de noche varias veces. ¿Miramos si la cena alcanzó?'],
    planning: ['¡Mira quién está planificando más esta semana!'],
    'week-met': ['¡Meta de la semana cumplida! Chapuzón de celebración.'],
    start: ['¡Hola! Registra algo y estreno baile.'],
    daily: ['¿Qué tal va ese día?', 'Yo, tranquilo. ¿Y tú?', 'Aquí, flotando contigo.'],
  },
  direct: {
    reaction: ['Registrado.', 'Sumado.'],
    welcome: ['Volviste. Continúa donde ibas.'],
    rest: ['Día de descanso. Hoy no cuenta en contra.'],
    special: ['Jornada especial. Ajusta horarios sin problema.'],
    'hard-moment': ['Momento difícil. Si tienes hambre, come.'],
    belly: ['Molestias anotadas. Si persisten, consulta a tu médico.'],
    'night-hunger': ['Hambre nocturna repetida. Revisa si tus comidas anteriores fueron suficientes.'],
    planning: ['Has planificado más que la semana pasada.'],
    'week-met': ['Meta semanal cumplida.'],
    start: ['Registra algo para empezar.'],
    daily: ['Listo cuando quieras.'],
  },
  minimal: {
    reaction: ['✓'], welcome: ['Hola de nuevo.'], rest: ['Descanso.'], special: ['Día especial.'],
    'hard-moment': ['Estoy aquí.'], belly: ['Con calma.'], 'night-hunger': ['¿Cena suficiente?'],
    planning: ['Más planificación.'], 'week-met': ['Semana cumplida.'], start: ['Hola.'], daily: ['·'],
  },
}

export type Moment = {
  personality: Personality
  today: string
  /** Full days without records before today. */
  away: number
  pause: 'rest' | 'special' | null
  weekMet: boolean
  everRecorded: boolean
  insights: readonly Insight[]
  /** Experience just earned in this visit. */
  earned: number
}

export function companionMessage(moment: Moment): Message {
  const pick = (occasion: Occasion) => {
    const options = lines[moment.personality][occasion]
    return options[Math.round(Date.parse(moment.today) / 86_400_000) % options.length]
  }
  const say = (occasion: Occasion, mood: Mood): Message => ({ text: pick(occasion), mood })
  const from = (id: Insight['id']) => moment.insights.find(row => row.id === id)
  const about = (insight: Insight, mood: Mood): Message => ({
    text: [pick(insight.id), insight.detail].filter(Boolean).join(' '), mood, insight,
  })

  // A hard moment comes before any celebration.
  const hard = from('hard-moment') ?? from('belly')
  if (hard) return about(hard, 'caring')
  if (moment.earned > 0) return say('reaction', 'happy')
  if (!moment.everRecorded) return say('start', 'welcome')
  if (moment.away >= comebackGap) return say('welcome', 'welcome')
  if (moment.pause) return say(moment.pause === 'rest' ? 'rest' : 'special', moment.pause === 'rest' ? 'resting' : 'calm')
  const night = from('night-hunger')
  if (night) return about(night, 'calm')
  if (moment.weekMet) return say('week-met', 'happy')
  const planning = from('planning')
  if (planning) return about(planning, 'happy')
  return say('daily', 'calm')
}
