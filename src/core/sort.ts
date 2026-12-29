import type { PoolResult, Tier } from './types'

export type Scope = 'round' | 'battle'

export interface BestStep {
  scope: Scope
  tier: Tier | null
  extra: number
  /** the item I would get; null when it cannot be known */
  itemCode: string | null
}

interface Pools {
  round: PoolResult | null
  battle: PoolResult | null
}

/** The cheapest step up in either pool. On a tie the battle wins: it is decided later. */
export function bestStep({ round, battle }: Pools): BestStep | null {
  const options: BestStep[] = []
  if (battle?.next) options.push({ scope: 'battle', ...battle.next })
  if (round?.next) options.push({ scope: 'round', ...round.next })
  return options.reduce<BestStep | null>(
    (best, option) => (best === null || option.extra < best.extra ? option : best),
    null,
  )
}

/** 0 = something to gain, 1 = already at the top, 2 = nothing known or no loot yet. */
function group(pools: Pools): number {
  if (bestStep(pools)) return 0
  return pools.round?.atTop || pools.battle?.atTop ? 1 : 2
}

export function compareBattles(a: Pools, b: Pools): number {
  const byGroup = group(a) - group(b)
  if (byGroup !== 0) return byGroup
  return (bestStep(a)?.extra ?? 0) - (bestStep(b)?.extra ?? 0)
}
