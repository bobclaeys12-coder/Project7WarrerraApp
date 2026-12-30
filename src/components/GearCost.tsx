import { useCallback, useEffect, useState } from 'react'
import { ApiError } from '../api/client'
import { loadGear } from '../api/gear'
import type { GearSnapshot } from '../api/gear'
import type { Player } from '../api/load'
import { BATTLE_BONUS, gearCost } from '../core/gear'
import { TIER_NAME, tierOf } from '../core/loot'
import { brief, coins, count, itemName } from '../format'
import { read, write } from '../storage'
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
  onLimit,
}: {
  player: Player
  /** gets the damage per gold up to which my gear pays off; null when not known */
  onLimit: (limit: number | null) => void
}) {
  const [gear, setGear] = useState<GearSnapshot | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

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

  const cost = gear && gearCost(gear.stats, gear.pieces, gear.ammo, gear.prices)
  const limit = cost?.breakEven ?? null
  useEffect(() => onLimit(limit), [limit, onLimit])

  const headline = cost
    ? cost.per1k === null || cost.breakEven === null
      ? 'price unknown'
      : `${coins(cost.per1k)} coins/1k dmg · limit ${brief(cost.breakEven)}/g`
    : busy
      ? 'calculating…'
      : 'not known'

  return (
    <details className="panel">
      <summary>
        My gear: <strong>{headline}</strong>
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
              Hitting for loot pays off below <strong>{count(cost.breakEven)} damage per gold</strong>. Above
              that, your gear costs more than the loot is worth. The /g numbers
              on the battles are green below this limit and red above it.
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
            Food and bounty are not included. Average market prices of {new Date(gear.at).toLocaleDateString()}.
          </p>
        </>
      )}
      <button type="button" onClick={() => void calculate()} disabled={busy}>
        {busy ? 'Calculating…' : 'Recalculate with the gear I wear now'}
      </button>
    </details>
  )
}
