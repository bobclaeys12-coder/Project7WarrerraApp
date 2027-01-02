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

export interface StepValue {
  /** extra damage per extra gold */
  perGold: number
  /** the lower tier this continues from; null when it counts from what I have now */
  from: Tier | null
}

/**
 * What it costs to go on to this step: the extra damage per extra gold compared with stopping at
 * a lower tier of `steps`, or with stopping now. A higher item replaces the lower one.
 * The strictest comparison counts. That is normally the tier just below, but when that tier is
 * itself poor value it would make this step look almost free, so then a lower stop counts.
 * Null when a price is missing or a cheaper stop already gives as much gold.
 */
export function stepValue(
  current: string | null,
  step: ReachStep,
  steps: PoolResult['steps'],
  prices: Prices,
): StepValue | null {
  const now = current === null ? 0 : prices[current]
  const then = prices[step.itemCode]
  if (now === undefined || then === undefined || then <= now) return null
  let value: StepValue = { perGold: step.extra / (then - now), from: null }
  for (const lower of steps) {
    if (lower.kind !== 'reach' || lower.tier >= step.tier) continue
    const gold = prices[lower.itemCode]
    if (gold === undefined || gold <= now) continue
    if (gold >= then) return null
    const perGold = (step.extra - lower.extra) / (then - gold)
    if (perGold > value.perGold) value = { perGold, from: lower.tier }
  }
  return value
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
      perGold: stepValue(pool.itemCode, step, pool.next, prices)?.perGold ?? null,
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
