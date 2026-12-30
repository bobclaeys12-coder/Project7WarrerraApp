/**
 * Collects how much damage each loot tier took in recently finished battles, grouped by
 * the total damage done, and writes src/core/tier-stats.json. Run now and then:
 *   npm run tier-stats
 * Needs Node 24+ (it imports TypeScript directly). Takes a few minutes: it stays well
 * under Warera's limit of 100 requests a minute.
 */
import { writeFileSync } from 'node:fs'
import { evaluatePool, isConsistent } from '../src/core/loot.ts'

const BATTLES = 100
const PER_REQUEST = 25
const PAUSE_MS = 1000
const MIN_POOLS = 4 // fewer than this in a band says little
/** Upper limits of the total-damage bands. */
const BANDS = [10e6, 30e6, 100e6, 300e6, 1e9, 3e9, Infinity]

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function batch(calls) {
  const replies = []
  for (let i = 0; i < calls.length; i += PER_REQUEST) {
    const part = calls.slice(i, i + PER_REQUEST)
    const input = encodeURIComponent(JSON.stringify(Object.fromEntries(part.map((c, k) => [k, c.input]))))
    const url = `https://api2.warera.io/trpc/${part.map((c) => c.name).join(',')}?batch=1&input=${input}`
    let response = await fetch(url)
    for (let tries = 0; response.status === 429 && tries < 3; tries++) {
      await sleep(30_000)
      response = await fetch(url)
    }
    if (!response.ok && response.status !== 207) throw new Error(`Warera answered ${response.status}`)
    const body = await response.json()
    replies.push(...body.map((reply) => reply.result?.data ?? null))
    await sleep(PAUSE_MS)
  }
  return replies
}

const battles = []
let cursor
while (battles.length < BATTLES) {
  const [page] = await batch([
    { name: 'battle.getBattles', input: { isActive: false, limit: 50, ...(cursor ? { cursor } : {}) } },
  ])
  battles.push(...page.items)
  cursor = page.nextCursor
  if (!cursor) break
}

const pools = battles.flatMap((b) => [
  { scope: 'battle', input: { battleId: b._id }, total: b.attacker.damages + b.defender.damages },
  ...b.rounds.flatMap((roundId, i) => {
    const round = b.roundsHistory[i]
    return round
      ? [{ scope: 'round', input: { roundId }, total: round.attackerDamages + round.defenderDamages }]
      : []
  }),
])
for (const pool of pools) Object.assign(pool, { entries: [], cursor: null, open: true, failed: false })

for (;;) {
  const open = pools.filter((pool) => pool.open)
  if (open.length === 0) break
  console.log(`${open.length} rankings still loading`)
  const pages = await batch(
    open.map((pool) => ({
      name: 'battleRanking.getRanking',
      input: {
        ...pool.input, dataType: 'damage', type: 'user', side: 'merged', limit: 100,
        ...(pool.cursor ? { cursor: pool.cursor } : {}),
      },
    })),
  )
  open.forEach((pool, i) => {
    const page = pages[i]
    if (!page) {
      pool.failed = true
      pool.open = false
      return
    }
    for (const item of page.items) {
      pool.entries.push({
        user: item.user, damage: item.value, rank: item.rank, itemCode: item.lootItem?.code ?? null,
      })
    }
    pool.cursor = page.nextCursor ?? null
    pool.open = pool.cursor !== null && pool.entries.at(-1)?.itemCode != null
  })
}

const good = pools.filter(
  (pool) => !pool.failed && isConsistent(pool.entries) && pool.entries.some((entry) => entry.itemCode),
)
console.log(`${good.length} of ${pools.length} pools usable`)

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = sorted.length / 2
  return Math.round(sorted.length % 2 ? sorted[Math.floor(mid)] : (sorted[mid - 1] + sorted[mid]) / 2)
}
const rows = good.map(({ scope, total, entries }) => {
  const { steps } = evaluatePool({ entries, me: null, players: entries.length, items: 0 })
  return {
    scope,
    total,
    needed: Object.fromEntries(steps.map((s) => [s.tier, s.kind === 'reach' ? s.cutoffDamage : null])),
  }
})
const bandsOf = (scope) =>
  BANDS.flatMap((to, i) => {
    const from = i === 0 ? 0 : BANDS[i - 1]
    const inBand = rows.filter((row) => row.scope === scope && row.total >= from && row.total < to)
    if (inBand.length < MIN_POOLS) return []
    const needed = {}
    for (const tier of [2, 3, 4, 5, 6]) {
      const values = inBand.map((row) => row.needed[tier]).filter((value) => value !== null)
      // A tier that is missing from most pools has no typical damage.
      needed[tier] = values.length >= Math.max(MIN_POOLS, inBand.length / 2) ? median(values) : null
    }
    return [{ from, to: to === Infinity ? null : to, pools: inBand.length, needed }]
  })

const stats = {
  collected: new Date().toISOString().slice(0, 10),
  battles: battles.length,
  round: bandsOf('round'),
  battle: bandsOf('battle'),
}
writeFileSync(new URL('../src/core/tier-stats.json', import.meta.url), JSON.stringify(stats, null, 1) + '\n')
if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(rows))
console.log(JSON.stringify(stats))
