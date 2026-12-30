import { describe, expect, it } from 'vitest'
import { loadGear } from '../api/gear'
import type { Batch, Reply } from '../api/client'
import { coins, millions } from '../format'
import { damagePerHit, gearCost } from './gear'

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
  expect([400_000, 600_000, 1_499_999, 2_345_678_901].map(millions)).toEqual(['<1M', '1M', '1M', '2,346M'])
  expect([0.0342, 1.66, 12.3, 640.2].map(coins)).toEqual(['0.034', '1.7', '12', '640'])
})
