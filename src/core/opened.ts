/** When I last opened each battle in the game: battle id → time in ms. */
export type Opened = Record<string, number>

/** After this long a battle no longer counts as recently opened. */
const RECENT_MS = 60 * 60_000

const recent = (opened: Opened, now: number): [string, number][] =>
  Object.entries(opened).filter(([, at]) => now - at < RECENT_MS)

/** Adds a battle and forgets the ones opened too long ago. */
export function markOpened(opened: Opened, id: string, now: number): Opened {
  return { ...Object.fromEntries(recent(opened, now)), [id]: now }
}

/** How long ago this battle was opened, and whether it was the last one; null when not recently. */
export function openedState(opened: Opened, id: string, now: number): { ago: number; last: boolean } | null {
  const list = recent(opened, now)
  const mine = list.find(([key]) => key === id)
  if (!mine) return null
  return { ago: Math.max(0, now - mine[1]), last: list.every(([, at]) => at <= mine[1]) }
}
