import type { CharacterProps } from './index'

/** A cartoon capybara in three quarters. Replace this file to change the character; the rules do not notice. */
export function Capybara({ mood, accessory, holding }: CharacterProps) {
  const happy = mood === 'happy'
  const asleep = mood === 'resting'
  const open = happy || mood === 'welcome'
  const paw = (d: string) => <path className="pet-paw-fill" d={d} />
  return (
    <g>
      <ellipse className="pet-ground" cx="80" cy="151" rx="70" ry="7" />
      <g className="pet-grass">
        <path d="M18 150q-1 -12 -8 -19M19 150q2 -15 5 -24M21 150q5 -9 12 -13" />
        <path d="M141 150q0 -12 -6 -18M143 150q3 -11 10 -15" />
      </g>

      <g className="pet-body">
        {/* pear-shaped body, sitting upright */}
        <path className="pet-fur pet-outline" d="M50 72C46 92 29 104 30 126C31 146 52 149 80 149C112 149 130 144 129 122C128 104 114 96 113 82Z" />
        <path className="pet-line" d="M52 100q-2 10 -12 16M46 128q4 12 14 15" />
        <path className="pet-paw-fill" d="M44 150q0 -9 14 -9t15 7q1 4 -4 3.500h-21q-4 0 -4 -1.500z" />
        <path className="pet-paw-fill" d="M95 150q0 -9 14 -9t15 7q1 4 -4 3.500h-21q-4 0 -4 -1.500z" />
        <path className="pet-line thin" d="M53 147v4M60 147v4M104 147v4M111 147v4" />

        <g className="pet-head">
          <g className="pet-ear late">
            <path className="pet-fur pet-outline" d="M72 32C68 14 84 8 89 17C93 25 90 31 86 34Z" />
            <path className="pet-inner" d="M77 29C74 19 83 15 85 21C86 26 84 29 82 30Z" />
          </g>
          {/* head */}
          <path className="pet-fur pet-outline" d="M40 74C35 48 50 28 76 29C94 30 102 26 122 27C144 28 155 44 153 64C151 85 139 95 121 94C106 93 98 102 80 101C58 100 44 92 40 74Z" />
          <g className="pet-ear">
            <path className="pet-fur pet-outline" d="M51 42C34 38 33 17 46 15C60 13 66 27 62 37Z" />
            <path className="pet-inner" d="M50 35C42 32 41 22 47 21C55 20 58 28 56 34Z" />
          </g>

          {/* the big blunt muzzle */}
          <g className="pet-nose">
            <path className="pet-muzzle pet-outline" d="M114 31C136 24 155 40 153 63C151 84 139 93 124 92C109 91 105 78 107 63C108 48 104 35 114 31Z" />
            <path className="pet-nostril" d="M119 43q6 0 9 5M147 42q-5 1 -7 6" />
            <path className="pet-line" d="M135 50q-2 10 -1 19" />
            {open ? (
              <g>
                <path className="pet-mouth" d="M122 70q12 5 24 -1q-1 16 -12 16t-12 -15z" />
                <path className="pet-tongue" d="M127 80q6 -5 13 0q-6 7 -13 0z" />
              </g>
            ) : <path className="pet-line" d={asleep ? 'M129 74q5 3 11 0' : 'M121 69q6 8 13 0q6 8 13 -1'} />}
            <path className="pet-shine" d="M112 41q4 -7 12 -8" />
          </g>
          <path className="pet-whiskers" d="M149 62l13 -3M149 68l13 3M111 68l-10 1M112 74l-9 5" />

          {asleep || happy ? (
            <path className="pet-line bold" d={asleep ? 'M76 54q10 9 21 0' : 'M76 58q10 -13 21 0'} />
          ) : (
            <g className="pet-eyes">
              <ellipse className="pet-eye" cx="88" cy="55" rx="9" ry="10.500" />
              <circle className="pet-glint" cx="91.500" cy="51" r="3.800" />
              <circle className="pet-glint" cx="84.500" cy="60" r="1.800" />
              <path className="pet-line thin" d="M80 49l-4 -3M82 46l-2 -4" />
            </g>
          )}
          <path className="pet-line bold" d={mood === 'caring' ? 'M78 40q10 -1 19 -7' : 'M77 39q9 -7 20 -3'} />
          <ellipse className="pet-blush" cx="80" cy="76" rx="12" ry="7" />

          {accessory === 'glasses' && (
            <g className="pet-glasses">
              <circle cx="88" cy="55" r="15" />
              <path d="M103 53q5 -4 11 -1M73 53l-20 -8" />
            </g>
          )}
          {accessory === 'hat' && (
            <g>
              <path className="pet-hat pet-outline" d="M74 29q2 -24 26 -24t24 22z" />
              <path className="pet-hat pet-outline" d="M62 30q36 -11 76 -2q2 7 -8 7q-32 -6 -62 2q-9 1 -6 -7z" />
              <path className="pet-hat-band" d="M76 24q22 -7 46 -2" />
            </g>
          )}
          {accessory === 'leaf' && <path className="pet-leaf pet-outline" d="M100 29q-6 -24 22 -26q2 23 -22 26z" />}
          {accessory === 'flower' && (
            <g className="pet-flower">
              {[0, 72, 144, 216, 288].map(angle => <ellipse key={angle} className="pet-outline" cx="104" cy="17" rx="5.500" ry="9" transform={`rotate(${angle} 104 27)`} />)}
              <circle className="pet-light-dot pet-outline" cx="104" cy="27" r="5.500" />
            </g>
          )}
        </g>
        {accessory === 'scarf' && <path className="pet-scarf pet-outline" d="M46 89q30 22 76 6l2 11q-14 9 -30 10l-3 18l-13 -3l-1 -16q-18 -3 -31 -14z" />}

        {mood === 'caring' ? (
          <g>
            <path className="pet-held pet-outline" d="M93 108c-8 -15 -31 -3 -17 13l17 16l17 -16c14 -16 -9 -28 -17 -13z" />
            {paw('M61 113q10 -3 17 5q4 2 3 5t-6 1q1 5 -3 5t-6 -3q-5 -1 -7 -6z')}
            {paw('M125 113q-10 -3 -17 5q-4 2 -3 5t6 1q-1 5 3 5t6 -3q5 -1 7 -6z')}
          </g>
        ) : (
          <g>
            {holding && <g className="pet-fruit">
              <path className="pet-line" d="M93 104q-1 -8 3 -13" />
              <circle className="pet-tangerine pet-outline" cx="93" cy="122" r="19" />
              <path className="pet-leaf pet-outline" d="M94 101C86 89 70 92 66 102C76 112 90 110 94 101Z" />
              <path className="pet-vein" d="M71 102q11 -3 21 -2" />
              <ellipse className="pet-fruit-shine" cx="102" cy="114" rx="6" ry="5" />
            </g>}
            {mood === 'welcome'
              ? <g className="pet-wave">{paw('M46 108q-16 -8 -22 -20q-5 -2 -3 -6t5 -2q0 -5 4 -4t3 5q4 -2 5 2t-2 6q8 8 17 10z')}</g>
              : paw(holding ? 'M58 112q11 -4 19 5q4 2 3 5t-6 1q1 5 -3 5t-6 -3q-6 -1 -9 -7z' : 'M62 106q10 0 14 13q3 4 0 6t-5 -1q-1 4 -4 3t-3 -4q-5 -4 -2 -17z')}
            {paw(holding ? 'M129 112q-11 -4 -19 5q-4 2 -3 5t6 1q-1 5 3 5t6 -3q6 -1 9 -7z' : 'M110 106q-10 0 -14 13q-3 4 0 6t5 -1q1 4 4 3t3 -4q5 -4 2 -17z')}
          </g>
        )}
      </g>

      {/* once the garden grows, the fruit is put down beside it */}
      {!holding && (
        <g>
          <circle className="pet-tangerine pet-outline" cx="146" cy="143" r="10" />
          <path className="pet-leaf pet-outline" d="M146 133q2 -10 14 -8q-3 11 -14 8z" />
        </g>
      )}

      {!asleep && (
        <g className="pet-butterfly">
          <g transform="translate(17 52)">
            <path className="pet-wing" d="M0 0q-13 -13 -13 -1q0 10 13 3z" />
            <path className="pet-wing right" d="M0 0q13 -13 13 -1q0 10 -13 3z" />
            <path className="pet-line thin" d="M0 -3v9M0 -3l-3 -4M0 -3l3 -4" />
          </g>
        </g>
      )}
      {happy && <path className="pet-sparks" d="M16 16l3 7l7 3l-7 3l-3 7l-3 -7l-7 -3l7 -3zM156 14l2.500 6l6 2.500l-6 2.500l-2.500 6l-2.500 -6l-6 -2.500l6 -2.500zM150 104l2 4l4 2l-4 2l-2 4l-2 -4l-4 -2l4 -2z" />}
      {asleep && (
        <>
          <circle className="pet-bubble" cx="152" cy="56" r="7" />
          <g className="pet-sleep"><text x="138" y="22">z</text><text x="150" y="9">z</text></g>
        </>
      )}
    </g>
  )
}
