import { tierOf } from './loot'
import type { Tier } from './types'

/**
 * Scraps for dismantling an item, from the game's own code (1 Jan 2027):
 *   floor(base + bonus × durability left / maximum durability)
 */
const SCRAPS: Record<Tier, { base: number; bonus: number }> = {
  1: { base: 2, bonus: 4 },
  2: { base: 6, bonus: 12 },
  3: { base: 18, bonus: 36 },
  4: { base: 54, bonus: 108 },
  5: { base: 162, bonus: 324 },
  6: { base: 486, bonus: 972 },
}

/** `left` is the share of durability left: 1 is new, 0 is worn out. */
export function scrapsOf(tier: Tier, left: number): number {
  const { base, bonus } = SCRAPS[tier]
  return Math.floor(base + bonus * Math.min(1, Math.max(0, left)))
}

/** Coins for the scraps an item turns into by itself when it breaks. */
export function wornValue(code: string, scrapPrice: number | null): number {
  const tier = tierOf(code)
  return tier === null || scrapPrice === null ? 0 : scrapsOf(tier, 0) * scrapPrice
}
