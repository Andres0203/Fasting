import type { Scene } from '../data/schemas/life'
import { stages, type GardenItem } from '../domain/life/garden'

const flower = (x: number, y: number, tone: string) => (
  <g key={`${x} ${y}`} transform={`translate(${x} ${y})`}>
    <path className="g-stem" d="M0 0v12" />
    <g className={tone}>{[0, 72, 144, 216, 288].map(angle => <ellipse key={angle} cy="-4.500" rx="3" ry="4.500" transform={`rotate(${angle})`} />)}</g>
    <circle className="g-gold" r="2.500" />
  </g>
)

/** The drawing behind the companion. Each stage adds green; each item appears once unlocked. */
export function Garden({ stage, items, scene, still }: { stage: number; items: readonly GardenItem[]; scene: Scene; still: boolean }) {
  const has = (id: GardenItem) => items.includes(id)
  return (
    <svg className={`garden ${scene}${still ? ' still' : ''}`} viewBox="0 0 320 220" role="img"
      aria-label={`Tu jardín: etapa ${stages[stage]}`} preserveAspectRatio="xMidYMid slice">
      <rect className="g-sky" width="320" height="220" />
      <circle className="g-sun" cx="262" cy="42" r="18" />
      {scene === 'night' && <path className="g-star" d="M40 30h.1M92 18h.1M150 40h.1M206 16h.1M296 74h.1M64 66h.1M230 82h.1" />}
      <g className="g-cloud"><path d="M36 52q2 -14 18 -11q7 -13 22 -5q14 -1 14 16z" /></g>
      {stage >= 2 && <path className="g-mountain" d="M-10 156l70 -68l52 56l46 -40l74 62l40 -30l58 46v44h-330z" />}
      <path className="g-hill" d="M0 150q70 -30 150 -6q90 -22 170 4v72h-320z" />
      {stage >= 3 && <path className="g-rainbow" d="M58 140q102 -124 204 0" />}
      <path className="g-ground" d="M0 178q90 -20 170 -4q80 -8 150 6v40h-320z" />

      {has('tree') && (
        <g className="g-sway">
          <path className="g-trunk" d="M34 184q4 -30 2 -52h10q-1 24 4 52z" />
          <path className="g-leaves" d="M10 128q-10 -30 20 -36q4 -26 30 -18q26 4 16 30q10 24 -22 26q-16 14 -30 2q-18 2 -14 -4z" />
        </g>
      )}
      {has('blossom') && (
        <g className="g-sway late">
          <path className="g-trunk" d="M276 184q4 -26 2 -46h9q-1 22 4 46z" />
          <path className="g-blossom" d="M252 138q-12 -26 16 -30q4 -22 28 -14q24 4 14 28q8 20 -20 22q-14 12 -26 0q-16 2 -12 -6z" />
        </g>
      )}
      {/* a seed is already there on the first day */}
      <g className="g-sway"><path className="g-stem" d="M62 196v-14" /><path className="g-leaf" d="M62 184q-12 0 -12 -10q11 0 12 10q1 -10 12 -10q0 10 -12 10z" /></g>
      {stage >= 1 && <path className="g-tuft" d="M14 204q0 -10 -6 -16M16 204q2 -12 6 -18M300 202q0 -10 -6 -16M302 202q3 -9 8 -14M96 210q-1 -8 -5 -13M98 210q3 -8 7 -12" />}
      {has('bush') && <path className="g-leaves g-sway" d="M236 196q-8 -20 14 -18q8 -18 24 -6q20 -4 18 16q4 12 -16 10h-30q-12 2 -10 -2z" />}
      {has('pond') && <g><ellipse className="g-water" cx="252" cy="206" rx="46" ry="10" /><path className="g-ripple" d="M232 205q10 4 20 0M258 209q9 3 18 0" /></g>}
      {has('stones') && <g className="g-stone"><ellipse cx="106" cy="214" rx="13" ry="5" /><ellipse cx="78" cy="208" rx="9" ry="4" /><ellipse cx="50" cy="212" rx="11" ry="4.500" /></g>}
      {has('flowers') && [flower(24, 194, 'g-petal'), flower(44, 204, 'g-petal-alt'), flower(296, 190, 'g-petal'), flower(216, 190, 'g-petal-alt')]}
      {has('lantern') && (
        <g>
          <path className="g-post" d="M84 188v-42h12v6" />
          <rect className="g-lamp" x="90" y="152" width="12" height="15" rx="4" />
        </g>
      )}
      {has('bird') && (
        <g className="g-bird">
          <ellipse className="g-bird-body" cx="222" cy="66" rx="11" ry="8" />
          <path className="g-bird-wing" d="M218 64q8 -10 14 -2q-6 8 -14 2z" />
          <path className="g-gold" d="M211 64l-7 2l7 3z" />
          <circle className="g-eye" cx="215" cy="64" r="1.400" />
        </g>
      )}
      {has('fireflies') && <g className="g-fireflies"><circle cx="70" cy="120" r="2.500" /><circle cx="112" cy="84" r="2" /><circle cx="214" cy="126" r="2.500" /><circle cx="246" cy="100" r="2" /><circle cx="300" cy="150" r="2" /></g>}
    </svg>
  )
}
