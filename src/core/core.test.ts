import { describe, expect, it } from 'vitest'
import fixture from './finished-battle.fixture.json'
import { evaluatePool, isConsistent, poolSize, tierOf } from './loot'
import { bestStep, compareBattles, stepValue } from './sort'
import { estimateRoundEnd, formatDuration, ticksToWin } from './time'
import type { PoolResult, RankEntry, ReachStep, Tier } from './types'

const ranking = (...rows: [string, number, string | null][]): RankEntry[] =>
  rows.map(([user, damage, itemCode], index) => ({ user, damage, itemCode, rank: index + 1 }))

const extras = (result: PoolResult) =>
  Object.fromEntries(result.steps.map((s) => [s.tier, s.kind === 'reach' ? s.extra : null]))

const real: RankEntry[] = fixture.entries.map((row, index) => ({
  user: `u${index + 1}`,
  damage: row[0] as number,
  itemCode: row[1] as string | null,
  rank: index + 1,
}))

describe('real finished battle', () => {
  const pool = { entries: real, players: fixture.players, items: 53 }

  it('matches the pool size rule and the rank order', () => {
    // damage of both rounds, from the battle record
    const total = 3268297 + 2427164 + 19050043 + 1944939
    expect(poolSize(total, 500_000)).toBe(53)
    expect(real.filter((e) => e.itemCode).length).toBe(53)
    expect(isConsistent(real)).toBe(true)
  })

  it('gives every requirement for someone without damage', () => {
    const result = evaluatePool({ ...pool, me: 'nobody' })
    expect(extras(result)).toEqual({ 2: 71_038, 3: 186_738, 4: 971_085, 5: null, 6: null })
    expect(result.rank).toBeNull()
    expect(result.anyHitEarnsItem).toBe(false)
  })

  it('knows what the players around a cutoff get', () => {
    const last = evaluatePool({ ...pool, me: 'u53' })
    expect(last).toMatchObject({ tier: 2, damage: 71_037, rank: 53 })
    const first = evaluatePool({ ...pool, me: 'u54' })
    expect(first).toMatchObject({ tier: null, rank: 54, next: [{ tier: 2, extra: 949, itemCode: 'boots2' }, { tier: 3 }] })
  })

  it('reports the top tier in this pool as done', () => {
    const top = evaluatePool({ ...pool, me: 'u9' })
    expect(top).toMatchObject({ tier: 4, atTop: true, next: [] })
    expect(extras(top)).toEqual({ 5: null, 6: null })
  })
})

describe('loot calculation', () => {
  it('follows the example from the brief, plus one to pass instead of tie', () => {
    const result = evaluatePool({
      entries: ranking(
        ['a', 90_000, 'sniper'],
        ['b', 50_000, 'pants4'],
        ['c', 40_000, 'rifle'],
        ['d', 30_000, 'boots3'],
        ['me', 10_000, 'gun'],
      ),
      me: 'me',
      players: 5,
      items: 5,
    })
    expect(result.tier).toBe(2)
    expect(extras(result)).toEqual({ 3: 20_001, 4: 40_001, 5: null, 6: null })
  })

  it('needs one more damage when tied with the lowest holder', () => {
    const result = evaluatePool({
      entries: ranking(['a', 500, 'boots3'], ['me', 500, 'boots2']),
      me: 'me',
      players: 2,
      items: 2,
    })
    expect(result.next).toMatchObject([{ tier: 3, extra: 1, itemCode: 'boots3' }])
  })

  it('uses the lowest of several tied holders', () => {
    const result = evaluatePool({
      entries: ranking(['a', 500, 'boots3'], ['b', 500, 'gloves3'], ['me', 20, null]),
      me: 'me',
      players: 3,
      items: 2,
    })
    expect(result.steps[1]).toMatchObject({ tier: 3, extra: 481, cutoffRank: 2, itemCode: 'gloves3' })
  })

  it('says any hit earns an item only when items outnumber players', () => {
    const entries = ranking(['a', 500, 'boots3'], ['b', 100, 'gun'])
    const more = evaluatePool({ entries, me: 'me', players: 2, items: 3 })
    expect(more.anyHitEarnsItem).toBe(true)
    const equal = evaluatePool({ entries, me: 'me', players: 2, items: 2 })
    expect(equal.anyHitEarnsItem).toBe(false)
    expect(equal.next).toMatchObject([{ tier: 2, extra: 101, itemCode: 'gun' }, { tier: 3 }])
  })

  it('handles a pool without items', () => {
    const result = evaluatePool({ entries: ranking(['a', 50, null]), me: 'me', players: 1, items: 0 })
    expect(result.steps.every((s) => s.kind === 'absent')).toBe(true)
    expect(result).toMatchObject({ next: [], atTop: false, tier: null })
  })

  it('uses my known damage when my entry is below the loaded part', () => {
    const result = evaluatePool({
      entries: ranking(['a', 500, 'boots2'], ['b', 400, null]),
      me: 'me',
      myDamage: 100,
      players: 90,
      items: 1,
    })
    expect(result).toMatchObject({ damage: 100, next: [{ tier: 2, extra: 401 }] })
  })

  it('never guesses the tier of an unknown item', () => {
    expect(tierOf('laser7')).toBeNull()
    const entries = ranking(['a', 900, 'laser7'], ['me', 500, 'boots3'])
    const other = evaluatePool({ entries, me: 'me', players: 2, items: 2 })
    expect(other.unknownItems).toEqual(['laser7'])
    const mine = evaluatePool({ entries, me: 'a', players: 2, items: 2 })
    expect(mine).toMatchObject({ tier: null, itemCode: 'laser7', steps: [], atTop: false })
  })

  it('ranks weapons with gear of the same colour', () => {
    expect(['knife', 'gun', 'rifle', 'sniper', 'tank', 'jet'].map(tierOf)).toEqual([1, 2, 3, 4, 5, 6])
    expect(['helmet6', 'chest5', 'case2', 'boots7'].map(tierOf)).toEqual([6, 5, null, null])
  })

  it('spots a ranking that changed while loading', () => {
    expect(isConsistent(ranking(['a', 9, 'boots3'], ['b', 8, 'boots4']))).toBe(false)
    expect(isConsistent(ranking(['a', 9, null], ['b', 8, 'boots2']))).toBe(false)
    expect(isConsistent(ranking(['a', 9, 'jet'], ['b', 8, 'gun'], ['c', 7, null]))).toBe(true)
  })
})

describe('sorting', () => {
  const pool = (over: Partial<PoolResult>): PoolResult => ({
    damage: 0, rank: null, tier: null, itemCode: null, steps: [], next: [], atTop: false,
    anyHitEarnsItem: false, items: 0, players: 0, unknownItems: [], ...over,
  })
  const reach = (tier: Tier, extra: number, itemCode: string): ReachStep => ({
    kind: 'reach', tier, extra, itemCode, cutoffDamage: 0, cutoffRank: 1,
  })
  const prices = { gun: 4, boots2: 4, rifle: 14, pants4: 50 }
  const only = (battle: PoolResult) => ({ round: null, battle })

  // The two battles from the request that introduced this order.
  const green = only(pool({ next: [reach(2, 4000, 'gun')] }))
  const blue = only(pool({ tier: 2, itemCode: 'boots2', next: [reach(3, 5000, 'rifle')] }))

  it('counts only the gold gained on top of the item I already have', () => {
    expect(bestStep(green, prices)).toEqual({ scope: 'battle', tier: 2, extra: 4000, perGold: 1000 })
    expect(bestStep(blue, prices)).toEqual({ scope: 'battle', tier: 3, extra: 5000, perGold: 500 })
    expect([green, blue].sort(compareBattles(prices))).toEqual([blue, green])
  })

  it('weighs both upcoming tiers, in round and battle', () => {
    const pools = {
      round: pool({ next: [reach(2, 4000, 'gun'), reach(3, 7000, 'rifle')] }),
      battle: pool({ next: [reach(4, 30_000, 'pants4')] }),
    }
    expect(bestStep(pools, prices)).toEqual({ scope: 'round', tier: 3, extra: 7000, perGold: 500 })
  })

  it('has no ratio when a price is missing or nothing is gained', () => {
    const step = reach(3, 5000, 'rifle')
    expect(stepValue(null, step, [], {})).toBeNull()
    expect(stepValue('boots2', step, [], { rifle: 14 })).toBeNull()
    expect(stepValue('boots2', step, [], { rifle: 4, boots2: 4 })).toBeNull()
  })

  it('counts only the extra step from the tier below', () => {
    const [toGreen, toBlue] = [reach(2, 1000, 'gun'), reach(3, 12_000, 'rifle')]
    const gold = { gun: 4.4, rifle: 13 }
    expect(stepValue(null, toGreen, [toGreen, toBlue], gold)).toEqual({ perGold: 1000 / 4.4, from: null })
    const blue = stepValue(null, toBlue, [toGreen, toBlue], gold)
    expect(blue?.from).toBe(2)
    expect(blue?.perGold).toBeCloseTo(1279.07, 2)
  })

  it('does not call a step cheap because the tier below it is poor value', () => {
    // From green alone: 100 damage for 9 gold. But nobody gets there without the first 12,000.
    const [toGreen, toBlue] = [reach(2, 12_000, 'gun'), reach(3, 12_100, 'rifle')]
    expect(stepValue(null, toBlue, [toGreen, toBlue], { gun: 4, rifle: 13 })).toEqual({ perGold: 12_100 / 13, from: null })
  })

  it('has no ratio when a cheaper tier already gives as much gold', () => {
    const [toGreen, toBlue] = [reach(2, 1000, 'gun'), reach(3, 12_000, 'rifle')]
    expect(stepValue(null, toBlue, [toGreen, toBlue], { gun: 13, rifle: 13 })).toBeNull()
  })

  it('orders: free item, by ratio, without price, at the top, unknown', () => {
    const free = only(pool({ anyHitEarnsItem: true }))
    const unpriced = only(pool({ next: [reach(2, 10, 'helmet2')] }))
    const top = only(pool({ atTop: true, tier: 5 }))
    const none = { round: null, battle: null }
    expect([none, top, unpriced, green, blue, free].sort(compareBattles(prices))).toEqual([
      free, blue, green, unpriced, top, none,
    ])
  })
})

describe('time estimate', () => {
  const rules = { pointsToWin: 300, tickPoints: { 1: 1, 100: 2, 200: 3, 300: 4, 400: 5, 500: 6 } }

  it('counts ticks with rising points per tick', () => {
    expect(ticksToWin(299, 299, rules)).toBe(1)
    expect(ticksToWin(278, 278, rules)).toBe(8) // 3 per tick: 302
    expect(ticksToWin(0, 0, rules)).toBe(184) // 100×1 + 50×2 + 34×3
  })

  const base = { attackerPoints: 278, defenderPoints: 0, nextTickAt: 60_000, now: 0 }

  it('estimates the end of the round', () => {
    expect(estimateRoundEnd(base, rules)).toBe(60_000 + 7 * 120_000)
  })

  it('formats durations', () => {
    expect([0, 59, 60, 125].map((m) => formatDuration(m * 60_000))).toEqual(['0m', '59m', '1h', '2h 5m'])
  })
})
