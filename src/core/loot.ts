import type { PoolResult, RankEntry, Safety, Step, Tier } from './types'

const WEAPON_TIER: Record<string, Tier> = { knife: 1, gun: 2, rifle: 3, sniper: 4, tank: 5, jet: 6 }
const GEAR = /^(?:helmet|chest|pants|boots|gloves)([1-6])$/

export const TIER_NAME: Record<Tier, string> = {
  1: 'Grey',
  2: 'Green',
  3: 'Blue',
  4: 'Purple',
  5: 'Yellow',
  6: 'Red',
}

const HIGHER_TIERS: Tier[] = [2, 3, 4, 5, 6]

/** null for a code we do not know, so a new item is never given a made-up tier. */
export function tierOf(code: string): Tier | null {
  const gear = GEAR.exec(code)
  return gear ? (Number(gear[1]) as Tier) : (WEAPON_TIER[code] ?? null)
}

/** One item per N damage, both sides combined. */
export function poolSize(totalDamage: number, damagePerItem: number): number {
  return damagePerItem > 0 ? Math.floor(totalDamage / damagePerItem) : 0
}

/**
 * Loot goes strictly by rank, so rarity can never rise further down the list.
 * If it does, the ranking changed while its pages were loading.
 */
export function isConsistent(entries: RankEntry[]): boolean {
  let lowest = Infinity
  let ended = false
  for (const entry of entries) {
    if (entry.itemCode === null) {
      ended = true
      continue
    }
    if (ended) return false
    const tier = tierOf(entry.itemCode)
    if (tier === null) continue
    if (tier > lowest) return false
    lowest = tier
  }
  return true
}

export interface PoolInput {
  /** merged ranking, best first, at least down to the last player with an item */
  entries: RankEntry[]
  me: string | null
  /** my damage when my entry is not among `entries` */
  myDamage?: number
  players: number
  items: number
}

export function evaluatePool({ entries, me, myDamage = 0, players, items }: PoolInput): PoolResult {
  const mine = me === null ? undefined : entries.find((entry) => entry.user === me)
  const damage = mine?.damage ?? myDamage
  const itemCode = mine?.itemCode ?? null
  const tier = itemCode === null ? null : tierOf(itemCode)

  const cutoffs = new Map<Tier, RankEntry>()
  const unknown = new Set<string>()
  for (const entry of entries) {
    if (entry.itemCode === null) continue
    const entryTier = tierOf(entry.itemCode)
    if (entryTier === null) unknown.add(entry.itemCode)
    else cutoffs.set(entryTier, entry) // best first, so the last one kept is the lowest
  }

  // With an item of unknown tier we cannot tell which tiers are above it.
  const mineUnknown = itemCode !== null && tier === null
  const steps: Step[] = mineUnknown
    ? []
    : HIGHER_TIERS.filter((t) => t > (tier ?? 0)).map((t) => {
        const cutoff = cutoffs.get(t)
        if (!cutoff) return { kind: 'absent', tier: t }
        return {
          kind: 'reach',
          tier: t,
          // +1: pass the lowest holder. How the game breaks a tie is not known.
          extra: Math.max(1, cutoff.damage - damage + 1),
          cutoffDamage: cutoff.damage,
          cutoffRank: cutoff.rank,
          itemCode: cutoff.itemCode!,
        }
      })

  const everyoneHasItem = entries.length > 0 && entries.every((entry) => entry.itemCode !== null)
  const anyHitEarnsItem =
    damage === 0 && items > players && (everyoneHasItem || players === 0)

  let next: PoolResult['next'] = null
  if (anyHitEarnsItem) next = { tier: null, extra: 1, itemCode: null }
  else {
    for (const step of steps) {
      if (step.kind === 'reach' && (next === null || step.extra < next.extra)) {
        next = { tier: step.tier, extra: step.extra, itemCode: step.itemCode }
      }
    }
  }

  return {
    damage,
    rank: damage > 0 ? (mine?.rank ?? entries.filter((e) => e.damage > damage).length + 1) : null,
    tier,
    itemCode,
    steps,
    next,
    atTop: tier !== null && !steps.some((step) => step.kind === 'reach'),
    anyHitEarnsItem,
    safety: mine && tier !== null ? safetyOf(entries, mine, tier, cutoffs.get(tier)!) : null,
    items,
    players,
    unknownItems: [...unknown],
  }
}

function safetyOf(entries: RankEntry[], mine: RankEntry, tier: Tier, cutoff: RankEntry): Safety {
  const below = entries.find((entry) => {
    if (entry.rank <= cutoff.rank) return false
    return entry.itemCode === null || tierOf(entry.itemCode) !== tier
  })
  return {
    playersToPass: cutoff.rank - mine.rank + 1,
    lead: below ? mine.damage - below.damage : null,
  }
}
