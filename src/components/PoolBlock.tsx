import type { Pool } from '../api/load'
import { verdictOf } from '../core/gear'
import type { Limits, Verdict } from '../core/gear'
import { TIER_NAME } from '../core/loot'
import { damagePerGold } from '../core/sort'
import type { BestStep, Prices } from '../core/sort'
import type { PoolResult, Tier } from '../core/types'
import { brief, count, itemName, price } from '../format'

export function TierTag({ tier }: { tier: Tier }) {
  return <span className={`tier tier--${tier}`}>{TIER_NAME[tier]}</span>
}

const VERDICT: Record<Verdict, { className: string; text: string }> = {
  profit: { className: 'is-profit', text: 'the loot pays for my gear' },
  cheaper: { className: 'is-cheaper', text: 'costs gold, but less than my best battle without loot' },
  loss: { className: 'is-loss', text: 'costs more than my best battle without loot' },
}
function ratioClass(perGold: number, limits: Limits | null): string {
  const verdict = verdictOf(perGold, limits)
  return verdict === null ? '' : VERDICT[verdict].className
}
function ratioTitle(perGold: number, limits: Limits | null): string {
  const base = 'Damage per gold gained'
  const verdict = verdictOf(perGold, limits)
  if (verdict === null) return base
  if (verdict === 'loss' && limits?.cheaper == null) return `${base}: the loot does not pay for my gear`
  return `${base}: ${VERDICT[verdict].text}`
}

/** My damage and the next two items; `best` marks the step this battle is ordered by. */
export default function PoolBlock({
  title,
  pool,
  prices,
  limits,
  best,
}: {
  title: string
  pool: Pool | null
  prices: Prices
  /** which damage per gold is worth it with my gear; null when not known */
  limits: Limits | null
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
        <NextSteps result={pool.result} prices={prices} limits={limits} best={best} />
      ) : (
        <p className="warn">{pool.message}</p>
      )}
    </section>
  )
}

function NextSteps({
  result,
  prices,
  limits,
  best,
}: {
  result: PoolResult
  prices: Prices
  limits: Limits | null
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
              <span className={`ratio ${ratioClass(perGold, limits)}`} title={ratioTitle(perGold, limits)}>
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
  limits,
}: {
  title: string
  pool: Pool | null
  prices: Prices
  limits: Limits | null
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
                        <span className={ratioClass(perGold, limits)} title={ratioTitle(perGold, limits)}>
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
