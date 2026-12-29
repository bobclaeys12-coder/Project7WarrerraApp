import type { Pool } from '../api/load'
import { TIER_NAME } from '../core/loot'
import type { PoolResult, Tier } from '../core/types'
import { count, itemName, price } from '../format'

export function TierTag({ tier }: { tier: Tier }) {
  return <span className={`tier tier--${tier}`}>{TIER_NAME[tier]}</span>
}

export type Prices = Record<string, number>

export default function PoolBlock({
  title,
  pool,
  prices,
}: {
  title: string
  pool: Pool | null
  prices: Prices
}) {
  return (
    <section className="pool">
      <h3>{title}</h3>
      {pool === null ? (
        <p className="muted">No active round right now.</p>
      ) : pool.ok ? (
        <Result result={pool.result} prices={prices} />
      ) : (
        <p className="warn">{pool.message}</p>
      )}
    </section>
  )
}

function Result({ result, prices }: { result: PoolResult; prices: Prices }) {
  const { damage, rank, tier, itemCode, steps, items, players, safety } = result
  return (
    <>
      <dl className="mine">
        <div>
          <dt>My damage</dt>
          <dd>{count(damage)}</dd>
        </div>
        <div>
          <dt>My rank</dt>
          <dd>{rank === null ? '–' : `#${count(rank)}`}</dd>
        </div>
        <div>
          <dt>On track for</dt>
          <dd>
            {itemCode === null ? (
              'No loot'
            ) : tier === null ? (
              `Unknown tier (${itemCode})`
            ) : (
              <>
                <TierTag tier={tier} /> {itemName(itemCode)}
                <span className="muted small value">{price(prices[itemCode])}</span>
              </>
            )}
          </dd>
        </div>
      </dl>

      {result.anyHitEarnsItem && (
        <p className="good">There are more items than players: any hit currently earns an item.</p>
      )}

      {steps.length > 0 && (
        <ul className="steps">
          {steps.map((step) => (
            <li key={step.tier} className={step.kind === 'absent' ? 'is-absent' : undefined}>
              <TierTag tier={step.tier} />
              {step.kind === 'reach' ? (
                <>
                  <strong>+{count(step.extra)}</strong>
                  <span className="muted">
                    #{count(step.cutoffRank)} has {count(step.cutoffDamage)}
                  </span>
                  <span className="muted value">
                    {itemName(step.itemCode)}, {price(prices[step.itemCode])}
                  </span>
                </>
              ) : (
                <span className="muted">Not in the pool yet</span>
              )}
            </li>
          ))}
        </ul>
      )}

      {safety && (
        <p className="muted small">
          You keep this tier until {count(safety.playersToPass)}{' '}
          {safety.playersToPass === 1 ? 'player passes' : 'players pass'} you
          {safety.lead !== null && `; the first one below it is ${count(safety.lead)} behind`}.
        </p>
      )}
      {result.unknownItems.length > 0 && (
        <p className="warn small">
          Unknown items in this pool: {result.unknownItems.join(', ')}. Their tier is not counted.
        </p>
      )}
      <p className="muted small">
        {count(items)} {items === 1 ? 'item' : 'items'} for {count(players)}{' '}
        {players === 1 ? 'player' : 'players'}
      </p>
    </>
  )
}
