import type { BattleView, SideView } from '../api/load'
import { bestStep } from '../core/sort'
import type { Scope } from '../core/sort'
import { formatDuration } from '../core/time'
import { count, itemName, price } from '../format'
import PoolBlock, { TierTag } from './PoolBlock'
import type { Prices } from './PoolBlock'

const SCOPE: Record<Scope, string> = { round: 'Active round', battle: 'Whole battle' }

export function poolsOf(battle: BattleView) {
  return {
    round: battle.round?.ok ? battle.round.result : null,
    battle: battle.battle.ok ? battle.battle.result : null,
  }
}

export default function BattleCard({
  battle,
  prices,
  now,
}: {
  battle: BattleView
  prices: Prices
  now: number
}) {
  const { attacker, defender, ends, mySide } = battle
  return (
    <article className="card">
      <header className="card__head">
        <h2>{battle.region ?? 'Unknown region'}</h2>
        <a href={`https://app.warera.io/battle/${battle.id}`} target="_blank" rel="noreferrer">
          Open in game
        </a>
      </header>

      <Headline battle={battle} prices={prices} />

      <div className="sides">
        <SideBox label="Attacker" side={attacker} mine={mySide?.side === 'attacker' || !!mySide?.mixed} />
        <SideBox label="Defender" side={defender} mine={mySide?.side === 'defender' || !!mySide?.mixed} />
      </div>

      <p className="small muted">
        {battle.roundNumber !== null && `Round ${battle.roundNumber} · `}
        first to {battle.roundsToWin} rounds
        {ends && (
          <>
            {' · '}
            <span title="Estimate: assumes the side now leading the round wins every tick and every round it still needs.">
              Estimate: round ends in ~{formatDuration(ends.round - now)}, battle in ~
              {formatDuration(ends.battle - now)}
            </span>
          </>
        )}
      </p>
      <p className="small">
        {mySide
          ? mySide.mixed
            ? `You fought for both sides, mostly for the ${mySide.side}.`
            : `You fought for the ${mySide.side} (${battle[mySide.side].country}).`
          : battle.fought
            ? 'You fought here; your side could not be determined.'
            : "You haven't fought here. The damage needed is the same for either side."}
      </p>

      <div className="pools">
        <PoolBlock title={SCOPE.round} pool={battle.round} prices={prices} />
        <PoolBlock title={SCOPE.battle} pool={battle.battle} prices={prices} />
      </div>
    </article>
  )
}

function Headline({ battle, prices }: { battle: BattleView; prices: Prices }) {
  const pools = poolsOf(battle)
  const best = bestStep(pools)
  if (best) {
    return (
      <p className="headline">
        {best.tier === null ? (
          <strong>Any hit earns an item</strong>
        ) : (
          <>
            <strong>{count(best.extra)} more</strong> for <TierTag tier={best.tier} />
          </>
        )}
        <span className="scope">{SCOPE[best.scope]}</span>
        {best.itemCode !== null && (
          <span className="headline__item">
            {itemName(best.itemCode)}, {price(prices[best.itemCode])}
          </span>
        )}
      </p>
    )
  }
  const text =
    pools.round?.atTop || pools.battle?.atTop
      ? 'You hold the highest tier available'
      : pools.round || pools.battle
        ? 'No loot in the pool yet'
        : 'Loot could not be loaded'
  return <p className="headline headline--quiet">{text}</p>
}

function SideBox({ label, side, mine }: { label: string; side: SideView; mine: boolean }) {
  return (
    <div className={mine ? 'side is-mine' : 'side'}>
      <span className="small muted">
        {label}
        {mine && ' · you'}
      </span>
      <strong>{side.country}</strong>
      <span>
        {side.wins} {side.wins === 1 ? 'round' : 'rounds'} won
        {side.points !== null && ` · ${side.points} points`}
      </span>
      {side.bounty !== null && <span className="small muted">Bounty {side.bounty} per 1,000 damage</span>}
    </div>
  )
}
