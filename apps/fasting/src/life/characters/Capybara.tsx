import { useId } from 'react'
import type { CharacterProps } from './index'

/** A capybara sitting in profile. Replace this file to change the character; the rules do not notice. */
export function Capybara({ mood, accessory }: CharacterProps) {
  const id = useId()
  const fur = `url(#${id}fur)`
  const closed = mood === 'happy' || mood === 'resting'
  return (
    <g>
      <defs>
        <linearGradient id={`${id}fur`} x1="0" y1="0" x2="0.25" y2="1">
          <stop offset="0" className="pet-light" />
          <stop offset="1" className="pet-deep" />
        </linearGradient>
      </defs>
      <ellipse className="pet-ground" cx="78" cy="119" rx="70" ry="7" />
      <path className="pet-ripple" d="M14 121q12 4 24 0M112 122q12 4 26 0" />
      <g className="pet-grass">
        <path d="M16 118q-1 -12 -7 -18M17 118q1 -14 4 -22M19 118q5 -9 11 -13" />
        <path d="M142 118q0 -11 -5 -17M144 118q3 -10 9 -15" />
      </g>

      <g className="pet-body">
        {/* far legs */}
        <path className="pet-far" d="M94 92h11v24q0 3 -5.5 3t-5.5 -3z" />
        {/* barrel body */}
        <path fill={fur} d="M24 96C16 66 36 45 66 45c20 0 34 3 44 14c10 12 10 32 2 45c-8 12 -24 14 -50 14c-21 0 -34 -6 -38 -22z" />
        <path className="pet-belly" d="M54 112c14 5 34 5 46 -3c-4 9 -18 11 -30 10c-7 0 -13 -3 -16 -7z" />
        {/* folded hind leg */}
        <path className="pet-haunch" d="M32 96c0 -16 12 -26 26 -24c13 2 20 14 18 27c-2 9 -8 13 -14 15l14 1q6 1 5 4t-8 3h-27c-9 -4 -14 -14 -14 -26z" />
        <path className="pet-line thin" d="M68 116v4M74 116.5v3.500" />
        {/* near front leg */}
        <g className={mood === 'welcome' ? 'pet-paw waving' : 'pet-paw'}>
          <path fill={fur} d="M100 88q9 -3 13 4l-1 23q1 4 6 4t4 2t-8 1h-10q-4 -1 -4 -6z" />
          <path className="pet-line thin" d="M112 117.500v3M117 118v2.500" />
        </g>
        <path className="pet-strokes" d="M40 68l5 -4M52 58l6 -3M68 53l6 -2M34 82l3 -5M86 70l4 3M90 82l3 4M48 70l4 -2M76 62l5 1" />

        <g className="pet-head">
          <path className="pet-far pet-ear late" d="M93 30q-4 -13 5 -15q8 1 6 14z" />
          {/* long, blunt-muzzled head */}
          <path fill={fur} d="M76 70C74 46 84 28 102 27c10 -1 18 3 28 6c12 3 20 8 21 18c1 9 0 19 -7 23c-9 5 -20 2 -30 7c-10 6 -20 10 -28 7c-7 -3 -9 -10 -10 -18z" />
          <path className="pet-muzzle" d="M134 34c11 3 17 8 17 18c1 9 0 18 -7 22c-6 3 -13 2 -18 3c-6 -12 -5 -32 8 -43z" />
          <g className="pet-ear">
            <path fill={fur} d="M84 34q-7 -15 4 -18q11 -1 9 16z" />
            <path className="pet-inner" d="M87 30q-3 -9 2 -10q6 0 4 10z" />
          </g>
          {closed
            ? <path className="pet-line" d="M108 42q5 -4 10 0" />
            : (
              <g className="pet-eye-open">
                <ellipse className="pet-eye" cx="113" cy="42" rx="3.600" ry="3.900" />
                <circle className="pet-glint" cx="114.500" cy="40.500" r="1.200" />
              </g>
            )}
          <path className="pet-line thin" d="M107 35q6 -3 12 0" />
          <g className="pet-nose">
            <path className="pet-eye" d="M140 42q5 -1 6 3q-3 3 -7 0q-1 -2 1 -3z" />
            <path className="pet-line thin" d="M149 46q-1 4 -3 5" />
          </g>
          <path className="pet-line" d="M148 64q-8 5 -18 2q-3 -1 -5 -4" />
          <path className="pet-whiskers" d="M138 56l15 -3M138 60l15 2M137 64l12 6" />
          <ellipse className="pet-blush" cx="112" cy="55" rx="6" ry="3.500" />
          <path className="pet-strokes" d="M90 45l5 -3M94 56l4 -1M104 66l5 -1" />

          {accessory === 'leaf' && <path className="pet-leaf" d="M106 28q-2 -18 17 -20q1 18 -17 20z" />}
          {accessory === 'flower' && (
            <g className="pet-flower">
              {[0, 72, 144, 216, 288].map(angle => <ellipse key={angle} cx="100" cy="21" rx="3.800" ry="6.500" transform={`rotate(${angle} 100 28)`} />)}
              <circle className="pet-light-dot" cx="100" cy="28" r="3.800" />
            </g>
          )}
        </g>
        {accessory === 'scarf' && <path className="pet-scarf" d="M80 66q14 18 40 10l-1 9q-10 5 -19 4l4 17l-11 -2l-4 -16q-9 -5 -9 -22z" />}
      </g>

      {mood !== 'resting' && (
        <g className="pet-butterfly">
          <g transform="translate(30 30)">
            <path className="pet-wing" d="M0 0q-11 -11 -11 -1q0 8 11 3z" />
            <path className="pet-wing right" d="M0 0q11 -11 11 -1q0 8 -11 3z" />
            <path className="pet-line thin" d="M0 -3v8" />
          </g>
        </g>
      )}
      {mood === 'happy' && <g className="pet-sparks"><circle cx="58" cy="28" r="3" /><circle cx="152" cy="20" r="2.500" /><circle cx="72" cy="14" r="2" /></g>}
      {mood === 'resting' && <g className="pet-sleep"><text x="134" y="24">z</text><text x="146" y="13">z</text></g>}
    </g>
  )
}
