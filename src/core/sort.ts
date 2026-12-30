import type { PoolResult, ReachStep, Tier } from './types'

export type Scope = 'round' | 'battle'
/** average price per item code; a code without a known price is missing */
export type Prices = Record<string, number>

export interface BestStep {
  scope: Scope
  /** null when any hit earns an item: which one cannot be known */
  tier: Tier | null
  extra: number
  /** damage per gold gained; null when a price is missing */
  perGold: number | null
}

interface Pools {
  round: PoolResult | null
  battle: PoolResult | null
}

/**
 * Extra damage per gold gained on top of the item I am on track for now.
 * Null when a price is missing or the step would not gain anything.
 */
export function damagePerGold(current: string | null, step: ReachStep, prices: Prices): number | null {
  const now = current === null ? 0 : prices[current]
  const then = prices[step.itemCode]
  if (now === undefined || then === undefined || then <= now) return null
  return step.extra / (then - now)
}

/** Known ratios first, lowest first; without a ratio, by damage alone. */
function compareSteps(a: BestStep, b: BestStep): number {
  if (a.perGold !== null && b.perGold !== null) return a.perGold - b.perGold
  if (a.perGold !== null) return -1
  if (b.perGold !== null) return 1
  return a.extra - b.extra
}

/** The best value among the steps shown. On a tie the battle wins: it is decided later. */
export function bestStep({ round, battle }: Pools, prices: Prices): BestStep | null {
  const optionsIn = (scope: Scope, pool: PoolResult | null): BestStep[] => {
    if (!pool) return []
    // One hit for an item: nothing can be cheaper.
    if (pool.anyHitEarnsItem) return [{ scope, tier: null, extra: 1, perGold: 0 }]
    return pool.next.map((step) => ({
      scope,
      tier: step.tier,
      extra: step.extra,
      perGold: damagePerGold(pool.itemCode, step, prices),
    }))
  }
  return [...optionsIn('battle', battle), ...optionsIn('round', round)].sort(compareSteps)[0] ?? null
}

export function compareBattles(prices: Prices) {
  return (a: Pools, b: Pools): number => {
    const bestA = bestStep(a, prices)
    const bestB = bestStep(b, prices)
    if (bestA && bestB) return compareSteps(bestA, bestB)
    if (bestA) return -1
    if (bestB) return 1
    // Nothing to gain: already at the top goes before no loot or no data.
    const atTop = (pools: Pools) => (pools.round?.atTop || pools.battle?.atTop ? 0 : 1)
    return atTop(a) - atTop(b)
  }
}
