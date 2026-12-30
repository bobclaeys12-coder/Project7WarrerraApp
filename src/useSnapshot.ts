import { useCallback, useEffect, useRef, useState } from 'react'
import { ApiError, createClient } from './api/client'
import type { Batch } from './api/client'
import { loadSnapshot, loadStatic, noFacts } from './api/load'
import type { Facts, Player, Snapshot, StaticData } from './api/load'
import { read, write } from './storage'

/** A refresh is about 2 MB, so not more often than this by itself. */
const AUTO_REFRESH_MS = 5 * 60_000
const STATIC_MAX_AGE_MS = 24 * 60 * 60_000

export const batch = createClient()

async function getStatic(): Promise<StaticData> {
  const cached = read<{ at: number; data: StaticData }>('static-1')
  if (cached && Date.now() - cached.at < STATIC_MAX_AGE_MS) return cached.data
  const data = await loadStatic(batch)
  write('static-1', { at: Date.now(), data })
  return data
}

export function useSnapshot(player: Player | null) {
  const me = player?.id ?? null
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const run = useRef(0)
  const busy = useRef(false)
  const lastTry = useRef(0)
  const facts = useRef<Facts | null>(null)

  const load = useCallback(async () => {
    const mine = ++run.current
    busy.current = true
    lastTry.current = Date.now()
    setLoading(true)
    // Once replaced (another player), stop: every request counts towards Warera's limit.
    const own: Batch = async (calls) => {
      if (mine !== run.current) throw new ApiError('Replaced by a newer refresh.')
      return batch(calls)
    }
    try {
      facts.current ??= read<Facts>('facts-1') ?? noFacts()
      const next = await loadSnapshot(own, await getStatic(), me, facts.current)
      write('facts-1', facts.current)
      if (mine !== run.current) return // a newer refresh, or another player
      setSnapshot(next)
      setError(null)
    } catch (e) {
      if (mine !== run.current) return
      setError(e instanceof ApiError ? e.message : 'Something went wrong while reading the data.')
    } finally {
      if (mine === run.current) {
        busy.current = false
        setLoading(false)
      }
    }
  }, [me])

  const refresh = useCallback(() => {
    if (!busy.current) void load()
  }, [load])

  useEffect(() => {
    setSnapshot(null)
    void load()
    const check = () => {
      if (document.visibilityState !== 'visible' || busy.current) return
      if (Date.now() - lastTry.current >= AUTO_REFRESH_MS) void load()
    }
    const timer = setInterval(check, 10_000)
    document.addEventListener('visibilitychange', check)
    return () => {
      run.current++ // drop whatever is still loading for the previous player
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [load])

  return { snapshot, error, loading, refresh }
}
