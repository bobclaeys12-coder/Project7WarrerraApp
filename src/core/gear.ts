import { wornValue } from './scraps'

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
  /** coins for its scraps once worn out; 0 for ammo or without a scrap price */
  scraps: number
  /** average coins per hit, after those scraps; null when its price is not known */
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
  /** as a fraction: 0.15 is +15% */
  bonus: number = BATTLE_BONUS,
  /** coins per scrap; null leaves the scraps out */
  scrapPrice: number | null = null,
): GearCost {
  const lines = pieces.map(({ slot, code, maxState }): CostLine => {
    const price = prices[code]
    const wear = slot === 'weapon' ? 1 : 1 - share(stats.dodge)
    const scraps = wornValue(code, scrapPrice)
    return { slot, code, scraps, perHit: price === undefined ? null : ((price - scraps) / maxState) * wear }
  })
  if (ammo !== null) lines.push({ slot: 'ammo', code: ammo, scraps: 0, perHit: prices[ammo] ?? null })

  const damage = damagePerHit(stats) * (1 + bonus)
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

/** Damage per gold gained, up to which loot is worth hitting for. */
export interface Limits {
  /** the loot pays for the gear */
  profit: number
  /**
   * The loot does not pay for the gear, but damage is still cheaper than in my best
   * battle without loot. Infinity when any loot makes it cheaper; null when not set.
   */
  cheaper: number | null
}

/**
 * I use up my health anyway, if need be in the battle with my highest bonus and no loot.
 * Hitting for loot is the better deal while
 *   cost per 1k here - gold gained per 1k < cost per 1k in that best battle.
 */
export function limitsOf(loot: GearCost, best: GearCost | null): Limits | null {
  if (loot.per1k === null || loot.breakEven === null) return null
  if (best === null || best.per1k === null) return { profit: loot.breakEven, cheaper: null }
  const saved = loot.per1k - best.per1k
  return { profit: loot.breakEven, cheaper: saved > 0 ? 1000 / saved : Infinity }
}

export type Verdict = 'profit' | 'cheaper' | 'loss'

export function verdictOf(perGold: number, limits: Limits | null): Verdict | null {
  if (limits === null) return null
  if (perGold <= limits.profit) return 'profit'
  return limits.cheaper !== null && perGold <= limits.cheaper ? 'cheaper' : 'loss'
}

/** "70", "72,5" or "72.5%" → percent; null when it is not a usable bonus. */
export function parsePercent(text: string): number | null {
  const clean = text.trim().replace(/\s*%$/, '').replace(',', '.')
  if (!/^\d+(\.\d*)?$/.test(clean)) return null
  const value = Number(clean)
  return value <= 1000 ? value : null
}
