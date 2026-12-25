import type { ComponentType } from 'react'
import type { Accessory, characterIds } from '../../data/schemas/life'
import type { Mood } from '../../domain/life/messages'
import { Capybara } from './Capybara'

/** A character only draws itself for a mood and an accessory. The rules never depend on which one it is. */
export type CharacterProps = { mood: Mood; accessory: Accessory }

export const characters: Record<typeof characterIds[number], { name: string; Draw: ComponentType<CharacterProps> }> = {
  capybara: { name: 'Capibara', Draw: Capybara },
}

const moods: Record<Mood, string> = { calm: 'tranquilo', happy: 'contento', welcome: 'saludando', resting: 'descansando' }

export function Companion({ character, mood, accessory, still }: CharacterProps & { character: typeof characterIds[number]; still: boolean }) {
  const { name, Draw } = characters[character]
  return (
    <svg className={`pet ${mood}${still ? ' still' : ''}`} viewBox="0 0 120 110" role="img" aria-label={`${name} ${moods[mood]}`}>
      <Draw mood={mood} accessory={accessory} />
    </svg>
  )
}
