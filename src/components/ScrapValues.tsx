import { TIER_NAME } from '../core/loot'
import { scrapsOf } from '../core/scraps'
import type { Tier } from '../core/types'
import { worth } from '../format'

const TIERS: Tier[] = [1, 2, 3, 4, 5, 6]

/** What an item of each colour pays in scraps, unused and when it breaks. */
export default function ScrapValues({ price }: { price: number }) {
  return (
    <section className="scraps">
      <h3>
        Worth in scraps <span className="muted">at {price.toFixed(3)} coins each</span>
      </h3>
      <ul>
        {TIERS.map((tier) => (
          <li key={tier}>
            <span className={`tier tier--${tier}`}>{TIER_NAME[tier]}</span>
            <strong>{worth(scrapsOf(tier, 1) * price)}</strong>
            <span className="muted">{scrapsOf(tier, 1)} scraps</span>
            <span className="muted">broken {worth(scrapsOf(tier, 0) * price)}</span>
          </li>
        ))}
      </ul>
      <p className="muted">
        Top: coins for an unused item. Broken: what you get automatically when it breaks. In between it drops evenly with durability.
      </p>
    </section>
  )
}
