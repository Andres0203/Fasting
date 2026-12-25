import { useState, type ComponentType } from 'react'
import type { Accessory, characterIds } from '../../data/schemas/life'
import type { Mood } from '../../domain/life/messages'
import { Capybara } from './Capybara'

/** A character only draws itself for a mood and an accessory. The rules never depend on which one it is. */
export type CharacterProps = { mood: Mood; accessory: Accessory; /** Only while the garden is a seed. */ holding: boolean }

export const characters: Record<typeof characterIds[number], { name: string; Draw: ComponentType<CharacterProps> }> = {
  capybara: { name: 'Capibara', Draw: Capybara },
}

const moods: Record<Mood, string> = { calm: 'tranquilo', happy: 'contento', welcome: 'saludando', resting: 'descansando', caring: 'acompañándote' }

type CompanionProps = CharacterProps & {
  character: typeof characterIds[number]
  still: boolean
  /** Lets a tap on the drawing answer with a little hop. It earns nothing. */
  touch?: boolean
}

export function Companion({ character, mood, accessory, holding, still, touch }: CompanionProps) {
  const { name, Draw } = characters[character]
  const [petted, setPetted] = useState(false)
  const drawing = (
    <svg className={`pet ${mood}${still ? ' still' : ''}${petted ? ' petted' : ''}`} viewBox="0 0 168 160"
      role="img" aria-label={`${name} ${moods[mood]}`}>
      <Draw mood={petted ? 'happy' : mood} accessory={accessory} holding={holding} />
      {petted && <path className="pet-heart" d="M140 100c-8 -12 -24 -2 -12 10l12 10l12 -10c12 -12 -4 -22 -12 -10z" />}
    </svg>
  )
  if (!touch) return drawing
  return (
    <button type="button" className="pet-touch" aria-label={`Acariciar ${name.toLowerCase()}`}
      onClick={() => { setPetted(true); window.setTimeout(() => setPetted(false), 1800) }}>
      {drawing}
    </button>
  )
}
