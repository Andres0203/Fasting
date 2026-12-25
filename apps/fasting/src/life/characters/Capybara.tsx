import type { CharacterProps } from './index'

/** A provisional drawing, in the app's mineral tones. Replace this file to change the character. */
export function Capybara({ mood, accessory }: CharacterProps) {
  const closed = mood === 'happy' || mood === 'resting'
  return (
    <g>
      <ellipse className="pet-shadow" cx="60" cy="104" rx="40" ry="4" />
      <g className="pet-body">
        <ellipse className="pet-fur" cx="60" cy="82" rx="36" ry="22" />
        <ellipse className="pet-belly" cx="60" cy="90" rx="20" ry="12" />
        <ellipse className="pet-dark" cx="44" cy="102" rx="9" ry="4" />
        <ellipse className="pet-dark" cx="76" cy="102" rx="9" ry="4" />
        {mood === 'welcome' && <ellipse className="pet-dark pet-wave" cx="94" cy="74" rx="6" ry="10" />}
        <g className="pet-head">
          <ellipse className="pet-dark pet-ear" cx="38" cy="30" rx="7" ry="8" />
          <ellipse className="pet-dark pet-ear late" cx="82" cy="30" rx="7" ry="8" />
          <rect className="pet-fur" x="32" y="28" width="56" height="48" rx="22" />
          <rect className="pet-belly" x="42" y="52" width="36" height="24" rx="12" />
          {closed ? (
            <>
              <path className="pet-line" d="M40 46q5 -5 10 0" />
              <path className="pet-line" d="M70 46q5 -5 10 0" />
            </>
          ) : (
            <>
              <circle className="pet-eye" cx="45" cy="45" r="3" />
              <circle className="pet-eye" cx="75" cy="45" r="3" />
            </>
          )}
          <circle className="pet-eye" cx="55" cy="60" r="1.8" />
          <circle className="pet-eye" cx="65" cy="60" r="1.8" />
          <path className="pet-line" d="M54 68q6 4 12 0" />
          {accessory === 'leaf' && <path className="pet-leaf" d="M60 28q-2 -16 14 -18q2 16 -14 18z" />}
          {accessory === 'flower' && (
            <g className="pet-flower">
              {[0, 72, 144, 216, 288].map(angle => <ellipse key={angle} cx="80" cy="22" rx="3.5" ry="6" transform={`rotate(${angle} 80 28)`} />)}
              <circle className="pet-belly" cx="80" cy="28" r="3.5" />
            </g>
          )}
        </g>
        {accessory === 'scarf' && <path className="pet-scarf" d="M36 70q24 14 48 0l2 8q-12 8 -18 8l3 14l-10 -2l-2 -12q-15 0 -25 -8z" />}
      </g>
      {mood === 'happy' && <g className="pet-sparks"><circle cx="18" cy="42" r="3" /><circle cx="104" cy="34" r="2.5" /><circle cx="100" cy="58" r="1.8" /></g>}
      {mood === 'resting' && <text className="pet-sleep" x="96" y="30">z</text>}
    </g>
  )
}
