import type { GearPiece, GearStats } from '../core/gear'
import { ApiError } from './client'
import type { Batch } from './client'

/** Everything needed to work out the cost, as it was at `at`. */
export interface GearSnapshot {
  /** the player it belongs to */
  player: string
  at: number
  stats: GearStats
  /** a pill (or its after-effect) that was active, in percent attack */
  pillPercent: number
  pieces: GearPiece[]
  ammo: string | null
  /** average price per item code; a code without a known price is missing */
  prices: Record<string, number>
}

const SLOTS = ['weapon', 'helmet', 'chest', 'gloves', 'pants', 'boots'] as const

interface ApiItem {
  code: string
  maxState?: number
}
type ApiEquipment = Partial<Record<(typeof SLOTS)[number], ApiItem | null>> & { ammo?: string | null }
interface ApiSkill {
  total?: number
  totalAfterSoftCap?: number
  buffsPercent?: number
  debuffsPercent?: number
}

const positive = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value > 0

/** What one scrap is worth on the market now; null when Warera does not say. */
export async function loadScrapPrice(batch: Batch): Promise<number | null> {
  const [market] = await batch([{ name: 'itemTrading.getPrices', input: {} }])
  const value = market?.ok ? (market.data as Record<string, unknown>).scraps : null
  return positive(value) ? value : null
}

export async function loadGear(
  batch: Batch,
  player: string,
  now: () => number = Date.now,
): Promise<GearSnapshot> {
  const [equipment, user] = await batch([
    { name: 'inventory.fetchCurrentEquipment', input: { userId: player } },
    { name: 'user.getUserById', input: { userId: player } },
  ])
  if (!equipment?.ok || !user?.ok) throw new ApiError('Warera did not send your gear. Try again.')
  const worn = equipment.data as ApiEquipment
  const skills = (user.data as { skills?: Record<string, ApiSkill> }).skills ?? {}
  const { attack, criticalChance, criticalDamages, precision, dodge } = skills
  if (
    !positive(attack?.total) ||
    criticalChance?.total === undefined ||
    criticalDamages?.total === undefined ||
    precision?.total === undefined
  ) {
    throw new ApiError('Warera did not send your fighting stats. Try again.')
  }

  const pieces = SLOTS.flatMap((slot): GearPiece[] => {
    const item = worn[slot]
    return item ? [{ slot, code: item.code, maxState: item.maxState ?? 100 }] : []
  })
  if (!pieces.some((piece) => piece.slot === 'weapon')) {
    throw new ApiError('You have no weapon equipped right now. Equip your usual gear and try again.')
  }

  const ammo = worn.ammo ?? null
  const codes = [...new Set(pieces.map((piece) => piece.code))]
  const [market, ...averages] = await batch([
    { name: 'itemTrading.getPrices', input: {} },
    ...codes.map((itemCode) => ({ name: 'gameStat.getEquipmentAvgByCode' as const, input: { itemCode } })),
  ])
  const prices: Record<string, number> = {}
  codes.forEach((code, i) => {
    const reply = averages[i]
    if (reply?.ok && positive(reply.data)) prices[code] = reply.data
  })
  const ammoPrice = ammo !== null && market?.ok ? (market.data as Record<string, unknown>)[ammo] : null
  if (ammo !== null && positive(ammoPrice)) prices[ammo] = ammoPrice

  return {
    player,
    at: now(),
    stats: {
      attack: attack.total,
      criticalChance: criticalChance.total,
      criticalDamages: criticalDamages.total,
      precision: precision.total,
      dodge: dodge?.totalAfterSoftCap ?? dodge?.total ?? 0,
    },
    pillPercent: (attack.buffsPercent ?? 0) + (attack.debuffsPercent ?? 0),
    pieces,
    ammo,
    prices,
  }
}
