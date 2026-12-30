const BASE_URL = 'https://api2.warera.io/trpc/'

/** The only calls this app can make. All of them just read public data. */
const READ_CALLS = [
  'battle.getBattles',
  'battleRanking.getRanking',
  'battleLootSummary.getByBattleAndUser',
  'country.getAllCountries',
  'gameConfig.getGameConfig',
  'gameStat.getEquipmentAvgByCode',
  'inventory.fetchCurrentEquipment',
  'itemTrading.getPrices',
  'region.getById',
  'search.searchAnything',
  'user.getUserById',
  'user.getUserLite',
] as const
export type ReadCall = (typeof READ_CALLS)[number]

export interface Call {
  name: ReadCall
  input: Record<string, unknown>
}

export type Reply = { ok: true; data: unknown } | { ok: false; notFound: boolean }

/** Its message is shown to the user as is. */
export class ApiError extends Error {}

const BATCH_SIZE = 25
const TIMEOUT_MS = 20_000
const WINDOW_MS = 60_000
/**
 * Warera allows 100 requests a minute per address, and the game itself may use
 * the same allowance. The browser cannot read how many are left, so we count.
 */
const MAX_PER_WINDOW = 70

export type Batch = (calls: Call[]) => Promise<Reply[]>

export function createClient(
  fetchFn: typeof fetch = (...args) => fetch(...args),
  now: () => number = Date.now,
): Batch {
  let sent: number[] = []

  async function send(calls: Call[]): Promise<Reply[]> {
    sent = sent.filter((at) => now() - at < WINDOW_MS)
    if (sent.length >= MAX_PER_WINDOW) {
      throw new ApiError('Too many requests in the last minute. Try again in a minute.')
    }
    sent.push(now())

    const names = calls.map((call) => call.name).join(',')
    const input = JSON.stringify(Object.fromEntries(calls.map((call, i) => [i, call.input])))
    let response: Response
    let body: unknown
    try {
      response = await fetchFn(`${BASE_URL}${names}?batch=1&input=${encodeURIComponent(input)}`, {
        credentials: 'omit',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
      body = await response.json().catch(() => null)
    } catch {
      throw new ApiError('Warera could not be reached. Check your connection.')
    }
    if (response.status === 429) {
      throw new ApiError('Warera says there were too many requests. Try again in a minute.')
    }
    // A batch in which some or all calls failed still answers with a full list.
    if (!Array.isArray(body) || body.length !== calls.length) {
      throw new ApiError(`Warera gave an unexpected answer (status ${response.status}).`)
    }
    return body.map((item): Reply => {
      const data = item?.result?.data
      if (data !== undefined) return { ok: true, data }
      return { ok: false, notFound: item?.error?.data?.code === 'NOT_FOUND' }
    })
  }

  return async (calls) => {
    for (const call of calls) {
      if (!READ_CALLS.includes(call.name)) throw new Error(`Not allowed: ${call.name}`)
    }
    const chunks: Call[][] = []
    for (let i = 0; i < calls.length; i += BATCH_SIZE) chunks.push(calls.slice(i, i + BATCH_SIZE))
    return (await Promise.all(chunks.map(send))).flat()
  }
}
