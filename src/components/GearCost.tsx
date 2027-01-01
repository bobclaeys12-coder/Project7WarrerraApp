import { useCallback, useEffect, useMemo, useState } from 'react'
import { ApiError } from '../api/client'
import { loadGear, loadScrapPrice } from '../api/gear'
import type { GearSnapshot } from '../api/gear'
import type { Player } from '../api/load'
import { BATTLE_BONUS, gearCost, limitsOf, parsePercent } from '../core/gear'
import type { Limits } from '../core/gear'
import { TIER_NAME, tierOf } from '../core/loot'
import { brief, coins, count, itemName } from '../format'
import { read, write } from '../storage'
import ScrapValues from './ScrapValues'
import { batch } from '../useSnapshot'

const AMMO_NAME: Record<string, string> = { lightAmmo: 'Light ammo', ammo: 'Ammo', heavyAmmo: 'Heavy ammo' }

function pieceName(code: string): string {
  if (AMMO_NAME[code]) return AMMO_NAME[code]
  const tier = tierOf(code)
  return tier === null ? itemName(code) : `${itemName(code)} (${TIER_NAME[tier].toLowerCase()})`
}

/** What 1,000 damage costs with my usual gear. Worked out once, then only when asked. */
export default function GearCost({
  player,
  onLimits,
}: {
  player: Player
  /** gets which damage per gold is worth it with my gear; null when not known */
  onLimits: (limits: Limits | null) => void
}) {
  const [gear, setGear] = useState<GearSnapshot | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  /** coins per scrap; the last known one until Warera answers */
  const [scrapPrice, setScrapPrice] = useState(() => read<number>('scrap-price'))
  /** my highest battle bonus, as typed */
  const [bestText, setBestText] = useState(() => read<string>('best-bonus') ?? '')

  const refreshScraps = useCallback(async () => {
    try {
      const next = await loadScrapPrice(batch)
      if (next === null) return
      write('scrap-price', next)
      setScrapPrice(next)
    } catch {
      // keep the last known price
    }
  }, [])
  useEffect(() => void refreshScraps(), [refreshScraps])

  const calculate = useCallback(async () => {
    setBusy(true)
    setError(null)
    try {
      const next = await loadGear(batch, player.id)
      write('gear-1', next)
      setGear(next)
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Your gear could not be read. Try again.')
    } finally {
      setBusy(false)
    }
  }, [player.id])

  useEffect(() => {
    const saved = read<GearSnapshot>('gear-1')
    if (saved?.player === player.id) setGear(saved)
    else void calculate()
  }, [player.id, calculate])

  const bestPercent = parsePercent(bestText)
  const { cost, best, limits } = useMemo(() => {
    const costAt = (bonus: number) => gear && gearCost(gear.stats, gear.pieces, gear.ammo, gear.prices, bonus, scrapPrice)
    const cost = costAt(BATTLE_BONUS)
    const best = bestPercent === null ? null : costAt(bestPercent / 100)
    return { cost, best, limits: cost && limitsOf(cost, best) }
  }, [gear, bestPercent, scrapPrice])
  useEffect(() => onLimits(limits), [limits, onLimits])

  const headline = cost
    ? cost.per1k === null || cost.breakEven === null
      ? 'price unknown'
      : `${coins(cost.per1k)} coins/1k dmg · limit ${brief(cost.breakEven)}/g`
    : busy
      ? 'calculating…'
      : 'not known'

  return (
    <div className="panel gear-panel">
    <details onToggle={(event) => event.currentTarget.open && void refreshScraps()}>
      <summary>
        <span>
          My gear at {Math.round(BATTLE_BONUS * 100)}%: <strong>{headline}</strong>
        </span>
      </summary>
      {error && (
        <p className="warn" role="alert">
          {error}
        </p>
      )}
      {gear && cost && (
        <>
          {cost.breakEven !== null && (
            <p>
              The /g numbers on the battles are <span className="is-profit">green</span> up to{' '}
              {count(cost.breakEven)}: the loot pays for your gear.
              {limits?.cheaper != null && (
                <>
                  {' '}
                  They are <span className="is-cheaper">yellow</span>{' '}
                  {limits.cheaper === Infinity ? 'above that' : `up to ${count(limits.cheaper)}`}: it costs
                  gold, but per 1k damage less than your best battle without loot.
                </>
              )}
              {limits?.cheaper !== Infinity && (
                <>
                  {' '}
                  Above that they are <span className="is-loss">red</span>.
                </>
              )}
            </p>
          )}
          <table>
            <thead>
              <tr>
                <th>Per hit</th>
                <th className="num">Coins</th>
              </tr>
            </thead>
            <tbody>
              {cost.lines.map((line) => (
                <tr key={line.slot}>
                  <td>{pieceName(line.code)}</td>
                  <td className="num">{line.perHit === null ? 'price unknown' : coins(line.perHit)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="muted">
            {count(cost.damagePerHit)} damage per hit on average, with your crits and misses and a{' '}
            {Math.round(BATTLE_BONUS * 100)}% battle bonus.
            {gear.pillPercent !== 0 &&
              ` Includes the ${gear.pillPercent > 0 ? '+' : ''}${gear.pillPercent}% attack of the pill active at that moment, but not its price.`}{' '}
            {scrapPrice !== null && 'The scraps you get when an item breaks are already taken off. '}
            Food and bounty are not included. Average market prices of {new Date(gear.at).toLocaleDateString()}.
          </p>
        </>
      )}
      {scrapPrice !== null && <ScrapValues price={scrapPrice} />}
      <button type="button" onClick={() => void calculate()} disabled={busy}>
        {busy ? 'Calculating…' : 'Recalculate with the gear I wear now'}
      </button>
    </details>
      <div className="best">
        <label htmlFor="best-bonus">My best battle:</label>
        <input
          id="best-bonus"
          className="best__input"
          value={bestText}
          inputMode="decimal"
          autoComplete="off"
          placeholder="70"
          onChange={(event) => {
            setBestText(event.target.value)
            write('best-bonus', event.target.value)
          }}
        />
        <span>%</span>
        {best?.per1k != null && limits?.cheaper != null ? (
          <strong>
            {coins(best.per1k)} coins/1k ·{' '}
            {limits.cheaper === Infinity ? 'any loot' : `limit ${brief(limits.cheaper)}/g`}
          </strong>
        ) : (
          bestPercent === null && (
            <span className="muted">{bestText.trim() ? 'Enter a number' : 'Enter your highest bonus'}</span>
          )
        )}
      </div>
    </div>
  )
}
