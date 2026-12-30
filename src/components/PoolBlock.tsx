import type { Pool } from '../api/load'
import { TIER_NAME } from '../core/loot'
import { damagePerGold } from '../core/sort'
import type { BestStep, Prices } from '../core/sort'
import type { PoolResult, Tier } from '../core/types'
import { brief, count, itemName, price } from '../format'

export function TierTag({ tier }: { tier: Tier }) {
  return <span className={`tier tier--${tier}`}>{TIER_NAME[tier]}</span>
}

/** Green when my gear costs less than the gold gained, red when it costs more. */
function ratioClass(perGold: number, limit: number | null): string {
  if (limit === null) return ''
  return perGold <= limit ? 'is-profit' : 'is-loss'
}
function ratioTitle(perGold: number, limit: number | null): string {
  const base = 'Damage per gold gained'
  if (limit === null) return base
  return `${base}: ${perGold <= limit ? 'profit' : 'loss'} with my gear`
}

/** My damage and the next two items; `best` marks the step this battle is ordered by. */
export default function PoolBlock({
  title,
  pool,
  prices,
  limit,
  best,
}: {
  title: string
  pool: Pool | null
  prices: Prices
  /** damage per gold up to which my gear pays off; null when not known */
  limit: number | null
  best: BestStep | null
}) {
  return (
    <section className="pool">
      <h3>
        {title}
        {pool?.ok && (
          <span className="pool__mine" title="My damage">
            <span className="sr-only">my damage </span>
            {count(pool.result.damage)}
          </span>
        )}
      </h3>
      {pool === null ? (
        <p className="muted">No active round</p>
      ) : pool.ok ? (
        <NextSteps result={pool.result} prices={prices} limit={limit} best={best} />
      ) : (
        <p className="warn">{pool.message}</p>
      )}
    </section>
  )
}

function NextSteps({
  result,
  prices,
  limit,
  best,
}: {
  result: PoolResult
  prices: Prices
  limit: number | null
  best: BestStep | null
}) {
  const { next, itemCode, anyHitEarnsItem, atTop, unknownItems } = result
  if (next.length === 0 && !anyHitEarnsItem) {
    if (atTop) return <p className="muted">Top tier reached</p>
    return <p className="muted">{unknownItems.length > 0 ? 'Unknown item, see details' : 'No loot yet'}</p>
  }
  return (
    <ul className="next">
      {anyHitEarnsItem && <li className={best?.tier === null ? 'is-best' : undefined}>Any hit earns an item</li>}
      {next.slice(0, anyHitEarnsItem ? 1 : 2).map((step) => {
        const perGold = damagePerGold(itemCode, step, prices)
        return (
          <li key={step.tier} className={best?.tier === step.tier ? 'is-best' : undefined}>
            <TierTag tier={step.tier} />
            <strong>+{count(step.extra)}</strong>
            {perGold !== null && (
              <span className={`ratio ${ratioClass(perGold, limit)}`} title={ratioTitle(perGold, limit)}>
                {brief(perGold)}/g
              </span>
            )}
          </li>
        )
      })}
    </ul>
  )
}

/** Everything else about a pool, shown on request. */
export function PoolDetails({
  title,
  pool,
  prices,
  limit,
}: {
  title: string
  pool: Pool | null
  prices: Prices
  limit: number | null
}) {
  if (!pool?.ok) return null
  const { steps, itemCode, unknownItems } = pool.result
  return (
    <section>
      <h3>{title}</h3>
      {steps.length > 0 && (
        <ul className="steps">
          {steps.map((step) => {
            if (step.kind === 'absent') {
              return (
                <li key={step.tier}>
                  <TierTag tier={step.tier} />
                  <span className="muted">Not in the pool yet</span>
                </li>
              )
            }
            const perGold = damagePerGold(itemCode, step, prices)
            return (
              <li key={step.tier}>
                <TierTag tier={step.tier} />
                <span>
                  <strong>+{count(step.extra)}</strong>{' '}
                  <span className="muted">
                    to pass #{count(step.cutoffRank)} ({count(step.cutoffDamage)})
                    <br />
                    {itemName(step.itemCode)}, {price(prices[step.itemCode])}
                    {perGold !== null && (
                      <>
                        {' · '}
                        <span className={ratioClass(perGold, limit)} title={ratioTitle(perGold, limit)}>
                          {count(perGold)} dmg/g
                        </span>
                      </>
                    )}
                  </span>
                </span>
              </li>
            )
          })}
        </ul>
      )}
      {unknownItems.length > 0 && (
        <p className="warn">Unknown items in this pool: {unknownItems.join(', ')}. Their tier is not counted.</p>
      )}
    </section>
  )
}
