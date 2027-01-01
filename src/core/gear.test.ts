import { describe, expect, it } from 'vitest'
import { loadGear } from '../api/gear'
import type { Batch, Reply } from '../api/client'
import { coins, millions } from '../format'
import { scrapsOf } from './scraps'
import { damagePerHit, gearCost, limitsOf, parsePercent, verdictOf } from './gear'

const stats = { attack: 1000, criticalChance: 50, criticalDamages: 200, precision: 90, dodge: 40 }

describe('damage per hit', () => {
  it('averages crits and misses', () => {
    // 90% hits at 1000 × (1 + 0.5 × 2), 10% misses at half damage without crits
    expect(damagePerHit(stats)).toBeCloseTo(0.9 * 2000 + 0.1 * 500)
  })
  it('caps chances at 100%', () => {
    expect(damagePerHit({ ...stats, precision: 120, criticalChance: 130 })).toBeCloseTo(3000)
  })
})

describe('gear cost', () => {
  const pieces = [
    { slot: 'weapon', code: 'sniper', maxState: 100 },
    { slot: 'boots', code: 'boots4', maxState: 100 },
  ]
  it('wears the weapon every hit, the rest only when not dodged, and adds ammo', () => {
    const cost = gearCost(stats, pieces, 'ammo', { sniper: 60, boots4: 50, ammo: 0.5 })
    expect(cost.lines.map((l) => l.perHit)).toEqual([0.6, expect.closeTo(0.3), 0.5])
    expect(cost.damagePerHit).toBeCloseTo(1850 * 1.15)
    expect(cost.per1k).toBeCloseTo((1.4 / (1850 * 1.15)) * 1000)
  })
  it('puts the limit at 4,000 damage per gold when 1k costs 0.25', () => {
    // 1,150 damage per hit with the bonus, so 0.2875 coins per hit is 0.25 per 1k
    const plain = { attack: 1000, criticalChance: 0, criticalDamages: 0, precision: 100, dodge: 0 }
    const cost = gearCost(plain, pieces.slice(0, 1), null, { sniper: 28.75 })
    expect(cost.per1k).toBeCloseTo(0.25)
    expect(cost.breakEven).toBeCloseTo(4000)
  })
  it('gives no total when a price is missing', () => {
    expect(gearCost(stats, pieces, null, { sniper: 60 })).toMatchObject({ per1k: null, breakEven: null })
  })
})

describe('scraps', () => {
  it('follows the game: a third is left of a worn-out item', () => {
    expect(([1, 2, 3, 4, 5, 6] as const).map((t) => scrapsOf(t, 1))).toEqual([6, 18, 54, 162, 486, 1458])
    expect(([1, 2, 3, 4, 5, 6] as const).map((t) => scrapsOf(t, 0))).toEqual([2, 6, 18, 54, 162, 486])
    expect(scrapsOf(4, 0.5)).toBe(108)
    expect(scrapsOf(2, 0.99)).toBe(17) // 17.88, rounded down
  })
  it('takes the scraps of worn gear off its price, not off ammo', () => {
    const pieces = [
      { slot: 'weapon', code: 'sniper', maxState: 100 },
      { slot: 'boots', code: 'boots5', maxState: 100 },
    ]
    const prices = { sniper: 60, boots5: 180, ammo: 0.5 }
    const cost = gearCost(stats, pieces, 'ammo', prices, 0.15, 0.25)
    expect(cost.lines.map((l) => l.scraps)).toEqual([13.5, 40.5, 0])
    // (60 - 13.5) / 100, and (180 - 40.5) / 100 × 60% not dodged
    expect(cost.lines.map((l) => l.perHit)).toEqual([expect.closeTo(0.465), expect.closeTo(0.837), 0.5])
    expect(cost.breakEven!).toBeGreaterThan(gearCost(stats, pieces, 'ammo', prices).breakEven!)
  })
})

describe('limits', () => {
  // 1,000 damage per hit without bonus; 0.46 coins per hit
  const plain = { attack: 1000, criticalChance: 0, criticalDamages: 0, precision: 100, dodge: 0 }
  const at = (bonus?: number) =>
    gearCost(plain, [{ slot: 'weapon', code: 'sniper', maxState: 100 }], null, { sniper: 46 }, bonus)

  it('compares the net cost of loot damage with my best battle', () => {
    // 0.40 per 1k at 15%, 0.23 per 1k at 100%: loot may cost up to 0.17 net less gold
    const limits = limitsOf(at(), at(1))!
    expect(limits.profit).toBeCloseTo(2500)
    expect(limits.cheaper).toBeCloseTo(1000 / 0.17)
    // exactly at that limit both cost the same per 1k
    expect(at().per1k! - 1000 / limits.cheaper!).toBeCloseTo(at(1).per1k!)
    expect([2400, 2600, 5800, 5900].map((r) => verdictOf(r, limits))).toEqual([
      'profit', 'cheaper', 'cheaper', 'loss',
    ])
  })
  it('makes any loot worth it when the best battle has no higher bonus', () => {
    expect(verdictOf(1e9, limitsOf(at(), at(0.15)))).toBe('cheaper')
  })
  it('knows only profit and loss without a best bonus, and nothing without prices', () => {
    expect(verdictOf(2600, limitsOf(at(), null))).toBe('loss')
    expect(limitsOf(gearCost(plain, [{ slot: 'weapon', code: 'x', maxState: 100 }], null, {}), null)).toBeNull()
    expect(verdictOf(1, null)).toBeNull()
  })
  it('reads a typed percentage', () => {
    expect(['70', ' 72,5 %', '72.5', '0'].map(parsePercent)).toEqual([70, 72.5, 72.5, 0])
    expect(['', 'abc', '-5', '5000'].map(parsePercent)).toEqual([null, null, null, null])
  })
})

describe('loading my gear', () => {
  const answers: Record<string, unknown> = {
    'inventory.fetchCurrentEquipment': { weapon: { code: 'sniper', maxState: 100 }, boots: { code: 'boots4', maxState: 100 }, ammo: 'ammo' },
    'user.getUserById': {
      skills: {
        attack: { total: 1000, buffsPercent: 60, debuffsPercent: 0 },
        criticalChance: { total: 50 }, criticalDamages: { total: 200 }, precision: { total: 90 },
        dodge: { total: 30, totalAfterSoftCap: 40 },
      },
    },
    'itemTrading.getPrices': { ammo: 0.5 },
    'gameStat.getEquipmentAvgByCode': 60,
  }
  const pretend = (over: Record<string, unknown> = {}): Batch => async (calls) =>
    calls.map((c): Reply => ({ ok: true, data: { ...answers, ...over }[c.name] }))

  it('reads gear, stats and prices', async () => {
    expect(await loadGear(pretend(), 'me', () => 5)).toEqual({
      player: 'me', at: 5, stats, pillPercent: 60, ammo: 'ammo',
      pieces: [{ slot: 'weapon', code: 'sniper', maxState: 100 }, { slot: 'boots', code: 'boots4', maxState: 100 }],
      prices: { sniper: 60, boots4: 60, ammo: 0.5 },
    })
  })
  it('asks for a weapon instead of calculating without one', async () => {
    await expect(loadGear(pretend({ 'inventory.fetchCurrentEquipment': {} }), 'me')).rejects.toThrow(/no weapon/)
  })
})

it('formats millions and small amounts', () => {
  expect([400_000, 600_000, 1_499_999, 999_400_000].map(millions)).toEqual(['<1M', '1M', '1M', '999M'])
  expect([999_600_000, 1_255_000_000, 12_340_000_000].map(millions)).toEqual(['1.0B', '1.3B', '12.3B'])
  expect([0.0342, 1.66, 12.3, 640.2].map(coins)).toEqual(['0.034', '1.7', '12', '640'])
})
