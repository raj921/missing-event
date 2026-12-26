export const PAGE_SIZE = 50
export const MAX_SHOWN = 1_000

/** How many events the address asks for with `?show=`. */
export function readShown(value: string) {
  const count = Number(value)
  if (!Number.isInteger(count)) return PAGE_SIZE
  return Math.min(MAX_SHOWN, Math.max(PAGE_SIZE, count))
}

/** What "Show 50 more" asks for next, or undefined when there is no more to show. */
export function nextShown(limit: number, matching: number) {
  if (matching > limit && limit < MAX_SHOWN)
    return Math.min(MAX_SHOWN, limit + PAGE_SIZE)
}
