const number = new Intl.NumberFormat('en-US')
export const count = (value: number): string => number.format(Math.round(value))

const short = new Intl.NumberFormat('en-US', { notation: 'compact', maximumSignificantDigits: 2 })
/** 12,345 → "12K", for places where the exact number does not matter. */
export const brief = (value: number): string => short.format(value)

/** To the nearest million, e.g. "123M"; from a billion with one decimal, e.g. "1.3B". */
export function millions(value: number): string {
  if (value < 500_000) return '<1M'
  // 999.5M and up would round to "1,000M"
  return value >= 999_500_000 ? `${(value / 1e9).toFixed(1)}B` : `${count(value / 1e6)}M`
}

const smallMoney = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 2 })
/** Small amounts keep two meaningful digits: 0.034, 1.7, 12. */
export const coins = (value: number): string =>
  value >= 100 ? count(value) : smallMoney.format(value)

/** Always two decimals under 100, to compare amounts in a row: 4.34, 39.04, 117. */
export const worth = (value: number): string => (value >= 100 ? count(value) : value.toFixed(2))

const money = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })
export const price = (value: number | undefined): string =>
  value === undefined ? 'price unknown' : `avg. price ${money.format(value)}`

/** Warera gives bounty per 1,000 damage; the game shows it per million. */
export const bounty = (per1k: number): string => `${money.format(per1k * 1000)}/mil`

/** "gloves5" → "Gloves"; the tier is already shown next to it. */
export function itemName(code: string): string {
  const name = code.replace(/\d+$/, '')
  return name.charAt(0).toUpperCase() + name.slice(1)
}
