import { useEffect, useMemo, useState } from 'react'
import type { Player } from './api/load'
import BattleCard, { poolsOf } from './components/BattleCard'
import GearCost from './components/GearCost'
import PlayerForm from './components/PlayerForm'
import TierChart from './components/TierChart'
import type { Limits } from './core/gear'
import { markOpened, openedState } from './core/opened'
import type { Opened } from './core/opened'
import { compareBattles } from './core/sort'
import { formatDuration } from './core/time'
import { read, write } from './storage'
import { useSnapshot } from './useSnapshot'

export default function App() {
  const [player, setPlayer] = useState<Player | null>(() => read<Player>('player'))
  const [onlyMine, setOnlyMine] = useState(() => read<boolean>('only-mine') ?? false)
  const { snapshot, error, loading, refresh } = useSnapshot(player)
  /** which damage per gold is worth it with my gear; null when not known */
  const [limits, setLimits] = useState<Limits | null>(null)
  /** battles I opened in the game */
  const [opened, setOpened] = useState<Opened>(() => read<Opened>('opened') ?? {})
  const [now, setNow] = useState(Date.now)

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000)
    return () => clearInterval(timer)
  }, [])
  // `now` only moves every 15 s, so right after a refresh it can be behind.
  const time = Math.max(now, snapshot?.at ?? 0)

  const filtering = onlyMine && player !== null
  const battles = useMemo(
    () => {
      const compare = compareBattles(snapshot?.prices ?? {})
      return (snapshot?.battles ?? [])
        .filter((battle) => !filtering || battle.fought)
        .sort((a, b) => compare(poolsOf(a), poolsOf(b)))
    },
    [snapshot, filtering],
  )

  return (
    <>
      <header className="top">
        <div className="top__row">
          <h1>Loot tracker</h1>
          <span className="small muted" aria-live="polite">
            {snapshot
              ? `${new Date(snapshot.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} (${formatDuration(time - snapshot.at)} ago)`
              : loading
                ? 'Loading battles…'
                : 'Nothing loaded yet'}
          </span>
          <button type="button" onClick={refresh} disabled={loading}>
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </header>

      <main>
        <div className="settings">
          <PlayerForm
            player={player}
            onChange={(next) => {
              setPlayer(next)
              write('player', next)
            }}
          />
          {player && (
            <label className="check small">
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
        {player && <GearCost key={player.id} player={player} onLimits={setLimits} />}
        <TierChart />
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
            <BattleCard
              key={battle.id}
              battle={battle}
              prices={snapshot!.prices}
              limits={limits}
              now={time}
              opened={openedState(opened, battle.id, time)}
              onOpen={() => {
                const next = markOpened(opened, battle.id, Date.now())
                setOpened(next)
                write('opened', next)
              }}
            />
          ))}
        </div>
        {snapshot && (
          <p className="small muted foot">
            These numbers are a snapshot: other players keep doing damage, and Warera updates its
            rankings about once a minute. Loot goes by damage rank with both sides combined. Battles
            are ordered by the least damage per gold gained (dmg/g), counting only the value on top of
            the item you are already on track for. Prices are Warera's average per item type; an item
            with better or worse stats can sell for more or less. Unofficial app, read-only.
          </p>
        )}
      </main>
    </>
  )
}
