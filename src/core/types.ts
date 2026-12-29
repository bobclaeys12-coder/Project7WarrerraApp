/** 2 = green … 6 = red. Tier 1 (grey) exists in the game but was never seen in a loot pool. */
export type Tier = 1 | 2 | 3 | 4 | 5 | 6

export type Side = 'attacker' | 'defender'

/** One player in a damage ranking, both sides combined. */
export interface RankEntry {
  user: string
  damage: number
  rank: number
  /** item this player is on track for; null when the pool runs out before this rank */
  itemCode: string | null
}

export type Step =
  | {
      kind: 'reach'
      tier: Tier
      extra: number
      cutoffDamage: number
      cutoffRank: number
      /** what I would get: loot goes by rank, so passing this player gives me their item */
      itemCode: string
    }
  /** nobody holds this tier: no such item is in the pool right now */
  | { kind: 'absent'; tier: Tier }

export interface Safety {
  /** this many players must pass me before I drop out of my tier */
  playersToPass: number
  /** my damage minus that of the first player just below my tier; null when there is nobody */
  lead: number | null
}

export interface PoolResult {
  damage: number
  /** null while I have no damage */
  rank: number | null
  tier: Tier | null
  itemCode: string | null
  /** every tier above mine, lowest first */
  steps: Step[]
  /** the cheapest step up; null when there is none */
  next: { tier: Tier | null; extra: number; itemCode: string | null } | null
  /** I hold the best tier that is in this pool */
  atTop: boolean
  /** more items than players: any hit currently earns an item */
  anyHitEarnsItem: boolean
  safety: Safety | null
  items: number
  players: number
  /** item codes this app does not know; their tier is never guessed */
  unknownItems: string[]
}
