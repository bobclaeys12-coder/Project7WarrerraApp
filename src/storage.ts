/** Small settings on this device. Storage may be blocked; the app then just forgets them. */
export function read<T>(key: string): T | null {
  try {
    return JSON.parse(localStorage.getItem(`loot:${key}`) ?? 'null') as T | null
  } catch {
    return null
  }
}

export function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(`loot:${key}`, JSON.stringify(value))
  } catch {
    // see above
  }
}
