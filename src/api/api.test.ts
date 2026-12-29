import { describe, expect, it, vi } from 'vitest'
import { ApiError, createClient } from './client'
import type { Batch, Call, Reply } from './client'
import { findPlayer, loadSnapshot, loadStatic, noFacts } from './load'
import type { StaticData } from './load'

const respond = (body: unknown, status = 200) =>
  vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch &
    ReturnType<typeof vi.fn>
const call: Call = { name: 'user.getUserLite', input: { userId: 'x' } }

describe('client', () => {
  it('joins calls into one GET request without credentials', async () => {
    const f = respond([{ result: { data: 1 } }, { error: { data: { code: 'NOT_FOUND' } } }], 207)
    const replies = await createClient(f)([call, call])
    expect(replies).toEqual([{ ok: true, data: 1 }, { ok: false, notFound: true }])
    const [url, init] = f.mock.calls[0] as [string, RequestInit]
    expect(url).toContain('/trpc/user.getUserLite,user.getUserLite?batch=1&input=')
    expect(init.method).toBeUndefined()
    expect(init.credentials).toBe('omit')
  })

  it('splits more than 25 calls', async () => {
    const f = vi.fn(async (url: string) => {
      const n = url.split('?')[0]!.split(',').length
      return new Response(JSON.stringify(Array(n).fill({ result: { data: n } })))
    })
    const replies = await createClient(f as unknown as typeof fetch)(Array(30).fill(call))
    expect(f).toHaveBeenCalledTimes(2)
    expect(replies).toHaveLength(30)
  })

  it('explains rate limits, bad answers and no connection', async () => {
    await expect(createClient(respond({}, 429))([call])).rejects.toThrow(/too many requests/)
    await expect(createClient(respond({}, 502))([call])).rejects.toThrow(/status 502/)
    const offline = vi.fn(async () => Promise.reject(new TypeError('x'))) as unknown as typeof fetch
    await expect(createClient(offline)([call])).rejects.toThrow(/connection/)
  })

  it('stops itself before the limit and recovers a minute later', async () => {
    let time = 0
    const batch = createClient(respond([{ result: { data: 1 } }]), () => time)
    for (let i = 0; i < 70; i++) await batch([call])
    await expect(batch([call])).rejects.toBeInstanceOf(ApiError)
    time = 60_000
    await expect(batch([call])).resolves.toHaveLength(1)
  })

  it('refuses anything that is not on the read list', async () => {
    const f = respond([])
    await expect(createClient(f)([{ name: 'battle.attack' as never, input: {} }])).rejects.toThrow()
    expect(f).not.toHaveBeenCalled()
  })
})

/* ------------------------------------------------ a small pretend Warera */

type Row = [user: string, damage: number, item?: string]
interface World {
  rankings: Record<string, Row[]>
  myTotals?: Record<string, number>
  fail?: (call: Call) => boolean
  pageSize?: number
}

const data: StaticData = {
  rules: {
    damagePerRoundItem: 200,
    damagePerBattleItem: 500,
    pointsToWin: 300,
    tickPoints: { 1: 1, 100: 2, 200: 3 },
  },
  countries: { A: 'Alphaland', D: 'Deltaland' },
}

const battle = (id: string, over = {}) => ({
  _id: id,
  type: 'war',
  roundsToWin: 2,
  attacker: { region: 'r9', country: 'A', wonRoundsCount: 1, damages: 0, moneyPer1kDamages: 0.5, moneyPool: 9 },
  defender: { region: 'r1', country: 'D', wonRoundsCount: 0, damages: 0, moneyPer1kDamages: 0.5, moneyPool: -1 },
  currentRound: {
    _id: `${id}-r`, number: 2, isActive: true,
    attacker: { damages: 600, points: 10 }, defender: { damages: 400, points: 5 },
    live: { nextTickAt: new Date(60_000).toISOString() },
  },
  ...over,
})

function pretend(battles: unknown[], world: World): Batch & { calls: Call[] } {
  const calls: Call[] = []
  const answer = (c: Call): Reply => {
    calls.push(c)
    if (world.fail?.(c)) return { ok: false, notFound: false }
    if (c.name === 'battle.getBattles') return { ok: true, data: { items: battles } }
    if (c.name === 'battleLootSummary.getByBattleAndUser') {
      const totalDmg = world.myTotals?.[c.input.battleId as string]
      return totalDmg ? { ok: true, data: { totalDmg } } : { ok: false, notFound: true }
    }
    if (c.name === 'region.getById') return { ok: true, data: { name: `Region ${c.input.regionId}` } }
    if (c.name === 'gameStat.getEquipmentAvgByCode') {
      return c.input.itemCode === 'gun' ? { ok: true, data: 5.5 } : { ok: true, data: null }
    }
    const rows = world.rankings[`${c.input.battleId ?? c.input.roundId}:${c.input.side}`]
    if (!rows) return { ok: false, notFound: true }
    const size = world.pageSize ?? 100
    const from = Number(c.input.cursor ?? 0)
    return {
      ok: true,
      data: {
        itemCount: rows.length,
        nextCursor: from + size < rows.length ? String(from + size) : null,
        items: rows.slice(from, from + size).map(([user, value, code], i) => ({
          user, value, rank: from + i + 1, ...(code ? { lootItem: { code } } : {}),
        })),
      },
    }
  }
  return Object.assign(async (list: Call[]) => list.map(answer), { calls })
}

const load = (batch: Batch, me: string | null = 'me') => loadSnapshot(batch, data, me, new Map(), noFacts(), () => 0)

describe('loading a snapshot', () => {
  const merged: Row[] = [['a', 500, 'boots4'], ['b', 300, 'gun'], ['me', 150], ['c', 50]]

  it('combines round, battle, side, names and time', async () => {
    const batch = pretend([battle('x')], {
      rankings: { 'x:merged': merged, 'x-r:merged': merged, 'x:attacker': [['a', 500], ['me', 150]], 'x:defender': [['b', 300]] },
      myTotals: { x: 150 },
    })
    const { battles } = await load(batch)
    const view = battles[0]!
    expect(view.attacker).toEqual({ country: 'Alphaland', wins: 1, points: 10, bounty: 0.5 })
    expect(view.defender.bounty).toBeNull()
    expect(view).toMatchObject({ fought: true, roundNumber: 2, mySide: { side: 'attacker', mixed: false } })
    expect(view.battle).toMatchObject({ ok: true, result: { damage: 150, rank: 3, items: 2, next: { tier: 2, extra: 151 } } })
    expect(view.round).toMatchObject({ ok: true, result: { items: 5 } })
    expect(view.ends!.battle).toBe(view.ends!.round)
  })

  it('names the defended region and prices the item I would get', async () => {
    const batch = pretend([battle('x')], { rankings: { 'x:merged': merged, 'x-r:merged': merged }, myTotals: { x: 150 } })
    const snapshot = await load(batch)
    expect(snapshot.battles[0]!.region).toBe('Region r1')
    expect(snapshot.battles[0]!.battle).toMatchObject({ result: { next: { itemCode: 'gun' } } })
    // no price known for boots4: left out, not shown as 0
    expect(snapshot.prices).toEqual({ gun: 5.5 })
  })

  it('still shows the loot when names and prices fail', async () => {
    const good = pretend([battle('x')], { rankings: { 'x:merged': merged, 'x-r:merged': merged } })
    const batch: Batch = async (calls) => {
      if (calls.some((c) => c.name === 'region.getById')) throw new ApiError('down')
      return good(calls)
    }
    const snapshot = await load(batch)
    expect(snapshot.prices).toEqual({})
    expect(snapshot.battles[0]).toMatchObject({ region: null, battle: { ok: true } })
  })

  it('reloads prices after an hour, and region names never', async () => {
    const facts = noFacts()
    const world: World = { rankings: { 'x:merged': [['a', 5, 'gun']], 'x-r:merged': [] } }
    const asked = async (time: number) => {
      const batch = pretend([battle('x')], world)
      await loadSnapshot(batch, data, 'me', new Map(), facts, () => time)
      return batch.calls.map((c) => c.name).filter((n) => /region|gameStat/.test(n))
    }
    expect(await asked(0)).toEqual(['region.getById', 'gameStat.getEquipmentAvgByCode'])
    expect(await asked(59 * 60_000)).toEqual([])
    expect(await asked(60 * 60_000)).toEqual(['gameStat.getEquipmentAvgByCode'])
  })

  it('recognises damage for both sides', async () => {
    const batch = pretend([battle('x')], {
      rankings: { 'x:merged': merged, 'x-r:merged': merged, 'x:attacker': [['me', 50]], 'x:defender': [['me', 100]] },
      myTotals: { x: 150 },
    })
    expect((await load(batch)).battles[0]!.mySide).toEqual({ side: 'defender', mixed: true })
  })

  it('keeps paging the round until I am found, and stops at the end of the loot otherwise', async () => {
    const world: World = {
      rankings: { 'x:merged': merged, 'x-r:merged': merged }, myTotals: { x: 150 }, pageSize: 1,
    }
    const pages = (b: { calls: Call[] }) => b.calls.filter((c) => c.input.roundId === 'x-r').length
    const mine = pretend([battle('x')], world)
    expect((await load(mine)).battles[0]!.round).toMatchObject({ result: { damage: 150, rank: 3 } })
    expect(pages(mine)).toBe(3)
    const longer: Row[] = [...merged.slice(0, 2), ['c', 50], ['d', 40], ['e', 30]]
    const nobody = pretend([battle('x')], { ...world, rankings: { 'x-r:merged': longer }, myTotals: {} })
    await load(nobody)
    expect(pages(nobody)).toBe(3)
  })

  it('shows a requirement, not an error, for a battle without my damage', async () => {
    const batch = pretend([battle('x')], { rankings: { 'x:merged': [['a', 500, 'boots4']], 'x-r:merged': [] } })
    const view = (await load(batch)).battles[0]!
    expect(view).toMatchObject({ fought: false, mySide: null })
    expect(view.battle).toMatchObject({ result: { damage: 0, anyHitEarnsItem: true } })
  })

  it('reports a failed ranking without touching the rest', async () => {
    const batch = pretend([battle('x')], {
      rankings: { 'x:merged': merged, 'x-r:merged': merged },
      fail: (c) => c.input.roundId === 'x-r',
    })
    const view = (await load(batch)).battles[0]!
    expect(view.round).toEqual({ ok: false, message: expect.stringContaining('did not send') })
    expect(view.battle.ok).toBe(true)
  })

  it('never shows 0 damage when my damage could not be loaded', async () => {
    const batch = pretend([battle('x')], {
      rankings: { 'x:merged': [['a', 500, 'boots4']], 'x-r:merged': [] },
      fail: (c) => c.name === 'battleLootSummary.getByBattleAndUser',
    })
    const view = (await load(batch)).battles[0]!
    expect([view.battle.ok, view.round!.ok]).toEqual([false, false])
  })

  it('handles a battle between rounds', async () => {
    const batch = pretend([battle('x', { currentRound: undefined })], { rankings: { 'x:merged': merged } })
    expect((await load(batch)).battles[0]).toMatchObject({ round: null, ends: null, roundNumber: null })
  })

  it('looks up my side again only after new damage', async () => {
    const world: World = {
      rankings: { 'x:merged': merged, 'x-r:merged': merged, 'x:attacker': [['me', 150]], 'x:defender': [] },
      myTotals: { x: 150 },
    }
    const cache = new Map()
    await loadSnapshot(pretend([battle('x')], world), data, 'me', cache)
    const second = pretend([battle('x')], world)
    const snapshot = await loadSnapshot(second, data, 'me', cache)
    expect(second.calls.some((c) => c.input.side === 'attacker')).toBe(false)
    expect(snapshot.battles[0]!.mySide?.side).toBe('attacker')
  })
})

describe('settings and player', () => {
  it('refuses to calculate without loot settings', async () => {
    const batch: Batch = async () => [{ ok: true, data: {} }, { ok: true, data: [] }]
    await expect(loadStatic(batch)).rejects.toThrow(/loot settings/)
  })

  it('only accepts the exact username', async () => {
    const batch: Batch = async (calls) =>
      calls.map((c) =>
        c.name === 'search.searchAnything'
          ? { ok: true, data: { userIds: ['1', '2'] } }
          : { ok: true, data: { _id: c.input.userId, username: c.input.userId === '1' ? 'Bobby' : 'Bob' } },
      )
    expect(await findPlayer(batch, ' bob ')).toEqual({ id: '2', name: 'Bob' })
    expect(await findPlayer(batch, 'bo')).toBeNull()
  })
})
