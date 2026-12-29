const number = new Intl.NumberFormat('en-US')
export const count = (value: number): string => number.format(Math.round(value))

const money = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 })
export const price = (value: number | undefined): string =>
  value === undefined ? 'price unknown' : `avg. price ${money.format(value)}`

/** "gloves5" → "Gloves"; the tier is already shown next to it. */
export function itemName(code: string): string {
  const name = code.replace(/\d+$/, '')
  return name.charAt(0).toUpperCase() + name.slice(1)
}
