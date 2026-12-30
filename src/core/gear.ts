/**
 * What it costs to deal damage with a set of gear.
 *
 * Measured on real hits (30 Dec 2026), as the game does not document it:
 * - the weapon loses 1 durability per hit, also on a miss, and one ammo is used;
 * - the other pieces lose 1 durability each, only when the hit is not dodged;
 * - damage = attack total × (1 + critical damage) on a critical hit;
 * - a miss does half damage and is never critical.
 */
export interface GearStats {
  /** attack including weapon, ammo, rank and any active pill */
  attack: number
  /** the rest in percent, as the game shows them */
  criticalChance: number
  criticalDamages: number
  precision: number
  dodge: number
}

export interface GearPiece {
  slot: string
  code: string
  maxState: number
}

const MISS_FACTOR = 0.5
/** The real bonus differs per battle and needs a login; the user chose this as a fixed estimate. */
export const BATTLE_BONUS = 0.15
const share = (percent: number): number => Math.min(100, Math.max(0, percent)) / 100

/** Average damage of one hit, before battle bonuses. */
export function damagePerHit(stats: GearStats): number {
  const hits = share(stats.precision)
  const critical = 1 + share(stats.criticalChance) * (stats.criticalDamages / 100)
  return stats.attack * (hits * critical + (1 - hits) * MISS_FACTOR)
}

export interface CostLine {
  slot: string
  code: string
  /** average coins per hit; null when its price is not known */
  perHit: number | null
}

export interface GearCost {
  /** including the battle bonus */
  damagePerHit: number
  lines: CostLine[]
  /** coins per 1,000 damage; null when a price is missing */
  per1k: number | null
  /** damage per gold at which the loot only just pays for the gear; null when not known */
  breakEven: number | null
}

export function gearCost(
  stats: GearStats,
  pieces: GearPiece[],
  ammo: string | null,
  prices: Record<string, number>,
): GearCost {
  const lines = pieces.map(({ slot, code, maxState }): CostLine => {
    const price = prices[code]
    const wear = slot === 'weapon' ? 1 : 1 - share(stats.dodge)
    return { slot, code, perHit: price === undefined ? null : (price / maxState) * wear }
  })
  if (ammo !== null) lines.push({ slot: 'ammo', code: ammo, perHit: prices[ammo] ?? null })

  const damage = damagePerHit(stats) * (1 + BATTLE_BONUS)
  let total: number | null = 0
  for (const line of lines) total = total === null || line.perHit === null ? null : total + line.perHit
  const known = total !== null && total > 0 && damage > 0
  return {
    damagePerHit: damage,
    lines,
    per1k: known ? (total! / damage) * 1000 : null,
    breakEven: known ? damage / total! : null,
  }
}
