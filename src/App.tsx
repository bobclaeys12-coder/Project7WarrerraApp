import { useEffect, useMemo, useState } from 'react'
import type { Player } from './api/load'
import BattleCard, { poolsOf } from './components/BattleCard'
import PlayerForm from './components/PlayerForm'
import { compareBattles } from './core/sort'
import { formatDuration } from './core/time'
import { read, write } from './storage'
import { useSnapshot } from './useSnapshot'

export default function App() {
  const [player, setPlayer] = useState<Player | null>(() => read<Player>('player'))
  const [onlyMine, setOnlyMine] = useState(() => read<boolean>('only-mine') ?? false)
  const { snapshot, error, loading, refresh } = useSnapshot(player)
  const [now, setNow] = useState(Date.now)

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000)
    return () => clearInterval(timer)
  }, [])
  // `now` only moves every 15 s, so right after a refresh it can be behind.
  const time = Math.max(now, snapshot?.at ?? 0)

  const filtering = onlyMine && player !== null
  const battles = useMemo(
    () =>
      (snapshot?.battles ?? [])
        .filter((battle) => !filtering || battle.fought)
        .sort((a, b) => compareBattles(poolsOf(a), poolsOf(b))),
    [snapshot, filtering],
  )

  return (
    <>
      <header className="top">
        <div className="top__row">
          <h1>Loot tracker</h1>
          <button type="button" onClick={refresh} disabled={loading}>
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
        <div className="top__row small">
          <span className="muted" aria-live="polite">
            {snapshot
              ? `Last updated ${new Date(snapshot.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} (${formatDuration(time - snapshot.at)} ago)`
              : loading
                ? 'Loading battles…'
                : 'Nothing loaded yet'}
          </span>
          {player && (
            <label className="check">
              <input
                type="checkbox"
                checked={onlyMine}
                onChange={(event) => {
                  setOnlyMine(event.target.checked)
                  write('only-mine', event.target.checked)
                }}
              />
              Only battles I've fought in
            </label>
          )}
        </div>
      </header>

      <main>
        <PlayerForm
          player={player}
          onChange={(next) => {
            setPlayer(next)
            write('player', next)
          }}
        />
        {error && (
          <p className="error" role="alert">
            {error}
            {snapshot && ' You are looking at the previous numbers.'}
          </p>
        )}
        {snapshot && battles.length === 0 && (
          <p className="empty">
            {filtering && snapshot.battles.length > 0
              ? `You haven't fought in any of the ${snapshot.battles.length} ongoing battles.`
              : 'There are no ongoing battles right now.'}
          </p>
        )}
        <div className="cards">
          {battles.map((battle) => (
            <BattleCard key={battle.id} battle={battle} prices={snapshot!.prices} now={time} />
          ))}
        </div>
        {snapshot && (
          <p className="small muted foot">
            These numbers are a snapshot: other players keep doing damage, and Warera updates its
            rankings about once a minute. Loot goes by damage rank with both sides combined. Prices
            are Warera's average per item type; an item with better or worse stats can sell for more or
            less. Unofficial
            app, read-only.
          </p>
        )}
      </main>
    </>
  )
}
