const TICK_MS = 2 * 60_000

export interface RoundRules {
  pointsToWin: number
  /** total points played → points per tick, e.g. { 1: 1, 100: 2 } */
  tickPoints: Record<string, number>
}

/** Ticks until the leader reaches the winning score, if the leader wins every tick. */
export function ticksToWin(leader: number, total: number, rules: RoundRules): number {
  const levels = Object.entries(rules.tickPoints)
    .map(([from, points]) => [Number(from), points] as const)
    .sort((a, b) => a[0] - b[0])
  let ticks = 0
  while (leader < rules.pointsToWin && ticks < 1000) {
    let points = 1
    for (const [from, value] of levels) if (total >= from) points = value
    leader += points
    total += points
    ticks++
  }
  return ticks
}

export interface TimeInput {
  attackerPoints: number
  defenderPoints: number
  /** epoch ms */
  nextTickAt: number | null
  now: number
}

/**
 * Same method as the game: assume whoever leads the round wins every tick.
 * Returns epoch ms.
 */
export function estimateRoundEnd(input: TimeInput, rules: RoundRules): number {
  const { attackerPoints, defenderPoints, now } = input
  const ticks = ticksToWin(
    Math.max(attackerPoints, defenderPoints),
    attackerPoints + defenderPoints,
    rules,
  )
  const firstTick = Math.max(input.nextTickAt ?? now + TICK_MS, now)
  return firstTick + Math.max(0, ticks - 1) * TICK_MS
}

export function formatDuration(ms: number): string {
  const minutes = Math.max(0, Math.round(ms / 60_000))
  if (minutes < 60) return `${minutes}m`
  const rest = minutes % 60
  return `${Math.floor(minutes / 60)}h${rest ? ` ${rest}m` : ''}`
}
