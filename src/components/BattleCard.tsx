import { useState } from 'react'
import type { CSSProperties } from 'react'
import type { BattleView, SideView } from '../api/load'
import type { Limits } from '../core/gear'
import { bestStep } from '../core/sort'
import type { Prices } from '../core/sort'
import { formatDuration } from '../core/time'
import { bounty, millions } from '../format'
import PoolBlock, { PoolDetails } from './PoolBlock'

const MINUTE = 60_000

export function poolsOf(battle: BattleView) {
  return {
    round: battle.round?.ok ? battle.round.result : null,
    battle: battle.battle.ok ? battle.battle.result : null,
  }
}

export default function BattleCard({
  battle,
  prices,
  limits,
  now,
  opened,
  onOpen,
}: {
  battle: BattleView
  prices: Prices
  limits: Limits | null
  now: number
  /** set when I opened this battle recently; `last` for the most recent one */
  opened: { ago: number; last: boolean } | null
  onOpen: () => void
}) {
  const [open, setOpen] = useState(false)
  const best = bestStep(poolsOf(battle), prices)
  const region = battle.region ?? 'Unknown region'
  const hasDetails = battle.battle.ok || !!battle.round?.ok
  return (
    <article className={opened?.last ? 'card card--last' : 'card'}>
      <header className="card__head">
        <div className="card__name">
          <h2>{region}</h2>
          {opened && (
            <span className={opened.last ? 'opened opened--last' : 'opened'}>
              ✓ {opened.last ? 'last opened' : opened.ago < MINUTE ? 'opened just now' : `opened ${formatDuration(opened.ago)} ago`}
            </span>
          )}
        </div>
        <a
          className="open-game"
          href={`https://app.warera.io/battle/${battle.id}`}
          target="_blank"
          rel="noreferrer"
          aria-label={`Open ${region} in game`}
          onClick={onOpen}
          onAuxClick={(event) => event.button === 1 && onOpen()}
        >
          Open in game
        </a>
        <div className="card__side">
          {battle.roundEnds !== null && <EndsIn ms={battle.roundEnds - now} />}
          {hasDetails && (
            <button
              type="button"
              className="link more"
              aria-expanded={open}
              aria-label={`Details for ${region}`}
              onClick={() => setOpen(!open)}
            >
              Details <span aria-hidden="true">{open ? '▴' : '▾'}</span>
            </button>
          )}
        </div>
      </header>

      <Score battle={battle} />

      <div className="pools">
        <PoolBlock title="Round" pool={battle.round} prices={prices} limits={limits} best={best?.scope === 'round' ? best : null} />
        <PoolBlock title="Battle" pool={battle.battle} prices={prices} limits={limits} best={best?.scope === 'battle' ? best : null} />
      </div>

      {open && hasDetails && (
        <div className="details">
          <PoolDetails title="Active round" pool={battle.round} prices={prices} limits={limits} />
          <PoolDetails title="Whole battle" pool={battle.battle} prices={prices} limits={limits} />
        </div>
      )}
    </article>
  )
}

function EndsIn({ ms }: { ms: number }) {
  const urgency = ms < 3 * MINUTE ? 'ends ends--now' : ms < 10 * MINUTE ? 'ends ends--soon' : 'ends'
  return (
    <span className={urgency} title="Estimate: assumes the side now leading the round wins every tick.">
      ends ~{formatDuration(ms)}
    </span>
  )
}

/** Rounds won in the middle; below it, two bars that grow towards the round's total damage. */
function Score({ battle: { attacker, defender, pointsToWin, roundDamage } }: { battle: BattleView }) {
  return (
    <div className="score">
      <SideName side={attacker} />
      <strong className="score__rounds" title="Rounds won">
        {attacker.wins}–{defender.wins}
      </strong>
      <SideName side={defender} />
      {attacker.points !== null && defender.points !== null && (
        <div className="score__points">
          <span>{attacker.points}</span>
          <Bar points={attacker.points} pointsToWin={pointsToWin} />
          <span className="score__damage" title="Total damage this round">
            {roundDamage !== null && millions(roundDamage)}
          </span>
          <Bar points={defender.points} pointsToWin={pointsToWin} />
          <span>{defender.points}</span>
        </div>
      )}
    </div>
  )
}

function SideName({ side }: { side: SideView }) {
  return (
    <span className="score__side">
      <span className="score__country" title={side.country}>
        {side.country}
      </span>
      {side.bounty !== null && (
        <span className="muted" title="Bounty per million damage">
          {bounty(side.bounty)}
        </span>
      )}
    </span>
  )
}

/** Green at the outer end, red where the round is won; `points` decides how much shows. */
function Bar({ points, pointsToWin }: { points: number; pointsToWin: number }) {
  const hidden = `${100 - Math.min(100, (points / pointsToWin) * 100)}%`
  return (
    <span className="bar" aria-hidden="true">
      <span style={{ '--hidden': hidden } as CSSProperties} />
    </span>
  )
}
