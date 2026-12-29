import { evaluatePool, isConsistent, poolSize } from '../core/loot'
import { estimateEnds } from '../core/time'
import type { RoundRules } from '../core/time'
import type { PoolResult, RankEntry, Side } from '../core/types'
import { ApiError } from './client'
import type { Batch, Call, Reply } from './client'

/* ------------------------------------------------------- what the API sends */

interface ApiSide {
  region?: string
  country?: string
  wonRoundsCount: number
  damages: number
  moneyPer1kDamages?: number
  moneyPool?: number
}
interface ApiRoundSide {
  damages: number
  points: number
}
interface ApiBattle {
  _id: string
  type?: string
  attacker: ApiSide
  defender: ApiSide
  roundsToWin: number
  currentRound?: {
    _id: string
    number: number
    isActive: boolean
    attacker: ApiRoundSide
    defender: ApiRoundSide
    live?: { nextTickAt?: string }
  }
}
interface ApiRanking {
  items: { user: string; value: number; rank: number; lootItem?: { code: string } | null }[]
  nextCursor?: string | null
  itemCount: number
}

/* ------------------------------------------------------------ what we show */

export interface Rules extends RoundRules {
  damagePerRoundItem: number
  damagePerBattleItem: number
}
export interface StaticData {
  rules: Rules
  countries: Record<string, string>
}
export interface Player {
  id: string
  name: string
}

export type Pool = { ok: true; result: PoolResult } | { ok: false; message: string }

export interface SideView {
  country: string
  wins: number
  points: number | null
  /** bounty per 1,000 damage, when there is money left */
  bounty: number | null
}
export interface BattleView {
  id: string
  /** region being fought over; null when its name could not be loaded */
  region: string | null
  type: string
  attacker: SideView
  defender: SideView
  roundsToWin: number
  roundNumber: number | null
  ends: { round: number; battle: number } | null
  fought: boolean
  /** side I fought on; `mixed` when I also hit for the other one. Null when not known. */
  mySide: { side: Side; mixed: boolean } | null
  /** null when there is no active round */
  round: Pool | null
  battle: Pool
}
export interface Snapshot {
  at: number
  battles: BattleView[]
  /** average price per item code; a code without a known price is missing */
  prices: Record<string, number>
}

const isNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value)

/* ----------------------------------------------------- settings and player */

export async function loadStatic(batch: Batch): Promise<StaticData> {
  const [config, countries] = await batch([
    { name: 'gameConfig.getGameConfig', input: {} },
    { name: 'country.getAllCountries', input: {} },
  ])
  const c = config?.ok
    ? (config.data as {
        loot?: { damagePerLootItem?: number; battleLootDamagePerLootItem?: number }
        battle?: { pointsToWinRound?: number; tickPoints?: Record<string, number> }
      })
    : null
  const perRound = c?.loot?.damagePerLootItem
  const perBattle = c?.loot?.battleLootDamagePerLootItem
  const pointsToWin = c?.battle?.pointsToWinRound
  const tickPoints = c?.battle?.tickPoints
  if (!isNumber(perRound) || !isNumber(perBattle) || !isNumber(pointsToWin) || !tickPoints) {
    throw new ApiError('Warera did not send its loot settings, so nothing can be calculated.')
  }
  if (!countries?.ok) throw new ApiError('Warera did not send the list of countries.')
  return {
    rules: {
      damagePerRoundItem: perRound,
      damagePerBattleItem: perBattle,
      pointsToWin,
      tickPoints,
    },
    countries: Object.fromEntries(
      (countries.data as { _id: string; name: string }[]).map((item) => [item._id, item.name]),
    ),
  }
}

/** Finds a player by exact username, ignoring capitals. */
export async function findPlayer(batch: Batch, username: string): Promise<Player | null> {
  const wanted = username.trim().toLowerCase()
  if (!wanted) return null
  const [found] = await batch([{ name: 'search.searchAnything', input: { searchText: username.trim() } }])
  if (!found?.ok) throw new ApiError('Searching for a username failed. Try again.')
  const ids = (found.data as { userIds?: string[] }).userIds ?? []
  if (ids.length === 0) return null
  const users = await batch(ids.map((userId) => ({ name: 'user.getUserLite', input: { userId } })))
  for (const user of users) {
    if (!user.ok) continue
    const { _id, username: name } = user.data as { _id: string; username: string }
    if (name.toLowerCase() === wanted) return { id: _id, name }
  }
  if (users.some((user) => !user.ok)) throw new ApiError('Checking the username failed. Try again.')
  return null
}

/* --------------------------------------------------------------- rankings */

interface RankingJob {
  input: { battleId: string } | { roundId: string }
  side: Side | 'merged'
  /** decides after each page whether to go on */
  needsMore: (entries: RankEntry[]) => boolean
  entries: RankEntry[]
  players: number
  cursor: string | null
  done: boolean
  failed: boolean
}

const job = (
  input: RankingJob['input'],
  side: RankingJob['side'],
  needsMore: RankingJob['needsMore'],
): RankingJob => ({
  input, side, needsMore, entries: [], players: 0, cursor: null, done: false, failed: false,
})

/** Loads all rankings page by page, combining the next page of each in one batch. */
async function runJobs(batch: Batch, jobs: RankingJob[]): Promise<void> {
  for (;;) {
    const open = jobs.filter((j) => !j.done)
    if (open.length === 0) return
    const replies = await batch(
      open.map((j): Call => ({
        name: 'battleRanking.getRanking',
        input: {
          ...j.input,
          dataType: 'damage',
          type: 'user',
          side: j.side,
          limit: 100,
          ...(j.cursor ? { cursor: j.cursor } : {}),
        },
      })),
    )
    open.forEach((j, i) => {
      const reply = replies[i]!
      if (!reply.ok) {
        // A ranking that does not exist yet simply has no players.
        j.failed = !(reply.notFound && j.entries.length === 0)
        j.done = true
        return
      }
      const page = reply.data as ApiRanking
      const seen = new Set(j.entries.map((entry) => entry.user))
      for (const item of page.items) {
        if (seen.has(item.user)) continue // moved down while we were loading
        j.entries.push({
          user: item.user,
          damage: item.value,
          rank: item.rank,
          itemCode: item.lootItem?.code ?? null,
        })
      }
      j.players = page.itemCount
      // An unchanged cursor would loop forever.
      const next = page.nextCursor ?? null
      j.done = next === null || next === j.cursor || page.items.length === 0 || !j.needsMore(j.entries)
      j.cursor = next
    })
  }
}

function toPool(j: RankingJob, me: string | null, items: number, myDamage = 0): Pool {
  if (j.failed) return { ok: false, message: 'Warera did not send this ranking.' }
  if (!isConsistent(j.entries)) {
    return { ok: false, message: 'The ranking changed while loading. Refresh to try again.' }
  }
  return {
    ok: true,
    result: evaluatePool({ entries: j.entries, me, myDamage, players: j.players, items }),
  }
}

/* ------------------------------------------------- region names and prices */

const PRICE_MAX_AGE_MS = 60 * 60_000

/** Extra facts that rarely change. Kept between refreshes, and on this device. */
export interface Facts {
  regions: Record<string, string>
  prices: Record<string, { at: number; value: number }>
}
export const noFacts = (): Facts => ({ regions: {}, prices: {} })

/**
 * Adds what is missing to `facts`. These are extras: when they cannot be loaded
 * the loot itself must still be shown, so failures only leave gaps.
 */
async function loadFacts(
  batch: Batch,
  facts: Facts,
  regionIds: string[],
  itemCodes: string[],
  now: number,
): Promise<void> {
  const regions = [...new Set(regionIds)].filter((id) => !facts.regions[id])
  const codes = [...new Set(itemCodes)].filter(
    (code) => now - (facts.prices[code]?.at ?? -Infinity) >= PRICE_MAX_AGE_MS,
  )
  if (regions.length + codes.length === 0) return
  let replies: Reply[]
  try {
    replies = await batch([
      ...regions.map((regionId): Call => ({ name: 'region.getById', input: { regionId } })),
      ...codes.map((itemCode): Call => ({ name: 'gameStat.getEquipmentAvgByCode', input: { itemCode } })),
    ])
  } catch {
    return
  }
  regions.forEach((id, i) => {
    const reply = replies[i]
    const name = reply?.ok ? (reply.data as { name?: string } | null)?.name : undefined
    if (name) facts.regions[id] = name
  })
  codes.forEach((code, i) => {
    const reply = replies[regions.length + i]
    if (reply?.ok && isNumber(reply.data) && reply.data > 0) {
      facts.prices[code] = { at: now, value: reply.data }
    } else delete facts.prices[code] // too old to show
  })
}

function itemsShown(pool: Pool | null): string[] {
  if (!pool?.ok) return []
  const { itemCode, steps } = pool.result
  return [
    ...(itemCode ? [itemCode] : []),
    ...steps.flatMap((step) => (step.kind === 'reach' ? [step.itemCode] : [])),
  ]
}

/* ------------------------------------------------------------- one refresh */

/** Remembers my side per battle, so it is only looked up again after new hits. */
export type SideCache = Map<string, { damage: number; mySide: BattleView['mySide'] }>

export async function loadSnapshot(
  batch: Batch,
  { rules, countries }: StaticData,
  me: string | null,
  sides: SideCache = new Map(),
  facts: Facts = noFacts(),
  now: () => number = Date.now,
): Promise<Snapshot> {
  const [list] = await batch([{ name: 'battle.getBattles', input: { isActive: true, limit: 100 } }])
  if (!list?.ok) throw new ApiError('Warera did not send the list of battles.')
  const battles = (list.data as { items: ApiBattle[] }).items

  const summaries = me
    ? await batch(
        battles.map((b): Call => ({
          name: 'battleLootSummary.getByBattleAndUser',
          input: { battleId: b._id, userId: me },
        })),
      )
    : []

  const plans = battles.map((battle, i) => {
    const summary = summaries[i]
    // "Not found" is Warera's answer for a battle I have not fought in.
    const summaryFailed = summary !== undefined && !summary.ok && !summary.notFound
    const myTotal = summary?.ok ? ((summary.data as { totalDmg?: number }).totalDmg ?? 0) : 0
    const lootLeft = (entries: RankEntry[]) => entries.at(-1)?.itemCode != null
    const foundMe = (entries: RankEntry[]) => entries.some((entry) => entry.user === me)
    const round = battle.currentRound?.isActive ? battle.currentRound : null
    return {
      battle,
      round,
      summaryFailed,
      myTotal,
      battleJob: job({ battleId: battle._id }, 'merged', (entries) =>
        lootLeft(entries) ||
        (myTotal > 0 && !foundMe(entries) && entries.at(-1)!.damage >= myTotal),
      ),
      // My round damage is only known from this list, so look until I am found.
      roundJob: round
        ? job({ roundId: round._id }, 'merged', (entries) =>
            lootLeft(entries) || (myTotal > 0 && !foundMe(entries)),
          )
        : null,
    }
  })
  await runJobs(batch, plans.flatMap((p) => (p.roundJob ? [p.battleJob, p.roundJob] : [p.battleJob])))

  /*
   * Which side did I fight on? One side always holds at least half of my
   * damage, so each side's list can stop once it drops below that.
   */
  const lookups = plans.flatMap((p) => {
    if (!me || p.myTotal === 0 || sides.get(p.battle._id)?.damage === p.myTotal) return []
    const ranked = p.battleJob.entries.find((entry) => entry.user === me)?.damage ?? p.myTotal
    const more = (entries: RankEntry[]) =>
      !entries.some((entry) => entry.user === me) && entries.at(-1)!.damage >= ranked / 2
    const input = { battleId: p.battle._id }
    return [
      { p, ranked, attacker: job(input, 'attacker', more), defender: job(input, 'defender', more) },
    ]
  })
  await runJobs(batch, lookups.flatMap((l) => [l.attacker, l.defender]))
  for (const { p, ranked, attacker, defender } of lookups) {
    const on = (j: RankingJob) => j.entries.find((entry) => entry.user === me)?.damage ?? 0
    const a = on(attacker)
    const d = on(defender)
    if (a + d === 0) continue // not in the lists yet; try again next time
    sides.set(p.battle._id, {
      damage: p.myTotal,
      mySide: { side: a >= d ? 'attacker' : 'defender', mixed: Math.max(a, d) < ranked },
    })
  }

  const at = now()
  const views = plans.map(({ battle, round, summaryFailed, myTotal, battleJob, roundJob }): BattleView => {
    const roundDamage = round ? round.attacker.damages + round.defender.damages : 0
    const totalDamage = battle.attacker.damages + battle.defender.damages + roundDamage
    const unknownMe: Pool = { ok: false, message: 'Warera did not send your damage here.' }
    const side = (which: Side): SideView => {
      const s = battle[which]
      return {
        country: countries[s.country ?? ''] ?? 'Unknown country',
        wins: s.wonRoundsCount,
        points: round ? round[which].points : null,
        bounty: s.moneyPer1kDamages && (s.moneyPool ?? 0) > 0 ? s.moneyPer1kDamages : null,
      }
    }
    const inRanking = [battleJob, roundJob].some((j) => j?.entries.some((e) => e.user === me))
    const nextTick = Date.parse(round?.live?.nextTickAt ?? '')
    return {
      id: battle._id,
      region: null,
      type: battle.type ?? '',
      attacker: side('attacker'),
      defender: side('defender'),
      roundsToWin: battle.roundsToWin,
      roundNumber: round?.number ?? null,
      ends: round
        ? estimateEnds(
            {
              attackerPoints: round.attacker.points,
              defenderPoints: round.defender.points,
              attackerWins: battle.attacker.wonRoundsCount,
              defenderWins: battle.defender.wonRoundsCount,
              roundsToWin: battle.roundsToWin,
              nextTickAt: Number.isNaN(nextTick) ? null : nextTick,
              now: at,
            },
            rules,
          )
        : null,
      fought: myTotal > 0 || inRanking,
      mySide: sides.get(battle._id)?.mySide ?? null,
      round: roundJob
        ? summaryFailed && !roundJob.entries.some((e) => e.user === me)
          ? unknownMe
          : toPool(roundJob, me, poolSize(roundDamage, rules.damagePerRoundItem))
        : null,
      battle:
        summaryFailed && !battleJob.entries.some((e) => e.user === me)
          ? unknownMe
          : toPool(battleJob, me, poolSize(totalDamage, rules.damagePerBattleItem), myTotal),
    }
  })

  const regionOf = (index: number) => battles[index]!.defender.region ?? ''
  await loadFacts(
    batch,
    facts,
    battles.flatMap((b) => (b.defender.region ? [b.defender.region] : [])),
    views.flatMap((view) => [...itemsShown(view.round), ...itemsShown(view.battle)]),
    at,
  )
  return {
    at,
    battles: views.map((view, i) => ({ ...view, region: facts.regions[regionOf(i)] ?? null })),
    prices: Object.fromEntries(Object.entries(facts.prices).map(([code, p]) => [code, p.value])),
  }
}
