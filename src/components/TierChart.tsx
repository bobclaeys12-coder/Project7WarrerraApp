import { useState } from 'react'
import { TIER_NAME } from '../core/loot'
import type { Scope } from '../core/sort'
import stats from '../core/tier-stats.json'
import type { Tier } from '../core/types'
import { brief, count } from '../format'

interface Band {
  from: number
  /** null for the open-ended last band */
  to: number | null
  pools: number
  /** typical damage of the lowest holder; null when the tier is usually not in the pool */
  needed: Record<string, number | null>
}

const TIERS: Tier[] = [2, 3, 4, 5, 6]
const WIDTH = 360
const HEIGHT = 230
const LEFT = 34
const RIGHT = 312
const TOP = 10
const BOTTOM = 196

function bandName({ from, to }: Band): string {
  if (from === 0) return `<${brief(to!)}`
  if (to === null) return `>${brief(from)}`
  const [low, high] = [brief(from), brief(to)]
  return low.at(-1) === high.at(-1) ? `${low.slice(0, -1)}–${high}` : `${low}–${high}`
}

/** How much damage each tier took in finished battles, by how big the battle was. */
export default function TierChart() {
  const [scope, setScope] = useState<Scope>('round')
  const [active, setActive] = useState<number | null>(null)
  const bands: Band[] = stats[scope]

  const values = bands.flatMap((b) => TIERS.flatMap((t) => b.needed[t] ?? []))
  if (values.length === 0) return null
  const low = Math.floor(Math.log10(Math.max(1, Math.min(...values))))
  const high = Math.ceil(Math.log10(Math.max(...values)))
  const x = (i: number) => LEFT + 18 + (i * (RIGHT - LEFT - 30)) / Math.max(1, bands.length - 1)
  const y = (v: number) =>
    BOTTOM - ((Math.log10(Math.max(1, v)) - low) / Math.max(1, high - low)) * (BOTTOM - TOP)
  const step = (RIGHT - LEFT - 30) / Math.max(1, bands.length - 1)

  const lines = TIERS.map((tier) => ({
    tier,
    points: bands.flatMap((b, i) => {
      const value = b.needed[tier]
      return value == null ? [] : [{ i, x: x(i), y: y(value) }]
    }),
  })).filter((line) => line.points.length > 0)

  const shown = active === null ? null : bands[active]
  return (
    <details className="panel">
      <summary>Damage needed per tier</summary>
      <p>
        <strong>Typical damage that got each tier</strong>, by total damage of the{' '}
        {scope === 'round' ? 'round' : 'battle'}
      </p>
      <div className="choice" role="group" aria-label="Loot pool">
        {(['round', 'battle'] as const).map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={scope === option}
            onClick={() => {
              setScope(option)
              setActive(null)
            }}
          >
            {option === 'round' ? 'Round loot' : 'Battle loot'}
          </button>
        ))}
      </div>
      <div className="chart" onPointerLeave={(event) => event.pointerType === 'mouse' && setActive(null)}>
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label="Line chart; the table below has the same numbers">
          {Array.from({ length: high - low + 1 }, (_, k) => 10 ** (low + k)).map((tick) => (
            <g key={tick}>
              <line className="chart__grid" x1={LEFT} x2={RIGHT} y1={y(tick)} y2={y(tick)} />
              <text x={LEFT - 5} y={y(tick) + 3} textAnchor="end">
                {brief(tick)}
              </text>
            </g>
          ))}
          {bands.map((b, i) => (
            <text key={b.from} x={x(i)} y={BOTTOM + 14} textAnchor="middle">
              {bandName(b)}
            </text>
          ))}
          <text x={(LEFT + RIGHT) / 2} y={HEIGHT - 4} textAnchor="middle">
            Total damage, both sides
          </text>
          {active !== null && <line className="chart__cross" x1={x(active)} x2={x(active)} y1={TOP} y2={BOTTOM} />}
          {lines.map(({ tier, points }) => {
            const end = points.at(-1)!
            return (
              <g key={tier}>
                <polyline
                  points={points.map((p) => `${p.x},${p.y}`).join(' ')}
                  style={{ stroke: `var(--line-${tier})` }}
                />
                {points.map((p) => (
                  <circle key={p.i} cx={p.x} cy={p.y} r={4} style={{ fill: `var(--line-${tier})` }} />
                ))}
                <text className="chart__name" x={end.x + 8} y={end.y + 3}>
                  {TIER_NAME[tier]}
                </text>
              </g>
            )
          })}
          {bands.map((b, i) => (
            <rect
              key={b.from}
              x={x(i) - step / 2}
              y={TOP}
              width={step}
              height={BOTTOM - TOP}
              fill="transparent"
              onPointerEnter={() => setActive(i)}
              onPointerDown={() => setActive(i)}
            />
          ))}
        </svg>
        {shown && (
          <div className={active! < bands.length / 2 ? 'tip tip--right' : 'tip'}>
            <span className="muted">{bandName(shown)} total damage</span>
            {[...TIERS].reverse().map((tier) => {
              const value = shown.needed[tier]
              return value == null ? null : (
                <span key={tier}>
                  <i style={{ background: `var(--line-${tier})` }} />
                  <strong>{count(value)}</strong> {TIER_NAME[tier]}
                </span>
              )
            })}
          </div>
        )}
      </div>
      <table>
        <thead>
          <tr>
            <th>Total</th>
            {TIERS.map((tier) => (
              <th key={tier} className="num">
                {TIER_NAME[tier]}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {bands.map((b, i) => (
            <tr key={b.from} className={active === i ? 'is-active' : undefined}>
              <td>{bandName(b)}</td>
              {TIERS.map((tier) => {
                const value = b.needed[tier]
                return (
                  <td key={tier} className="num">
                    {value == null ? '–' : brief(value)}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted">
        Median of the lowest damage that still got the tier, in {stats.battles} battles finished by{' '}
        {stats.collected}. – means the tier was usually not in the pool. Each line up in the
        graph is 10× more damage. Single battles can differ a lot.
      </p>
    </details>
  )
}
