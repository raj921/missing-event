import { useSyncExternalStore } from "react"

const never = () => () => {}
const at = (options: Intl.DateTimeFormatOptions) => (time: number) =>
  new Intl.DateTimeFormat("en-GB", options).format(time)

const minutes = at({ hour: "2-digit", minute: "2-digit" })
const seconds = at({ hour: "2-digit", minute: "2-digit", second: "2-digit" })
const shortDay = at({ day: "numeric", month: "short" })
const day = at({ day: "numeric", month: "long" })

/**
 * Times in the visitor's own time zone. The server doesn't know it, so every
 * time is blank until the page runs in the browser, never wrong.
 */
export function useClock(now: number) {
  const ready = useSyncExternalStore(
    never,
    () => true,
    () => false
  )
  const show = (format: (time: number) => string) => (time: number) => {
    if (!ready) return ""
    const today = shortDay(time) === shortDay(now)
    return today ? format(time) : `${shortDay(time)}, ${format(time)}`
  }
  return {
    ready,
    /** "02:14", with the day in front when it isn't today. */
    when: show(minutes),
    /** "02:14:09", with the day in front when it isn't today. */
    exact: show(seconds),
    /** "25 December" */
    day: (time: number) => (ready ? day(time) : ""),
    minutes,
    seconds,
  }
}
