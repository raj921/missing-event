import { Events } from "@/app/events/events"
import { Refresh } from "@/components/refresh"
import { getApps } from "@/lib/data/apps"
import {
  getEventDetails,
  getEvents,
  PAGE_SIZE,
  type EventFilters,
} from "@/lib/data/events"
import { statusSlugs } from "@/lib/words"

const MAX_SHOWN = 1_000

// The address holds the filters and the open event, so a link to either works
// and the phone's back gesture closes the event.
export default async function EventsPage({
  searchParams,
}: PageProps<"/events">) {
  const params = await searchParams
  const read = (name: string) => {
    const value = params[name]
    // Postgres can't search for a NUL character.
    return typeof value === "string"
      ? value.slice(0, 200).replaceAll("\0", "")
      : ""
  }
  const wholeNumber = (name: string, max: number) => {
    const value = Number(read(name))
    return Number.isInteger(value) && value > 0 && value <= max ? value : 0
  }
  const filters: EventFilters = {
    rank: statusSlugs.indexOf(read("status")),
    source: read("source"),
    appId: wholeNumber("app", 2_147_483_647),
    query: read("q"),
    limit: Math.max(PAGE_SIZE, wholeNumber("show", MAX_SHOWN)),
  }
  const [events, apps, open] = await Promise.all([
    getEvents(filters),
    getApps(),
    getEventDetails(read("event")),
  ])
  const [, retrying, sending] = events.counts.byStatus

  return (
    <>
      <Refresh busy={retrying + sending > 0} />
      <Events events={events} apps={apps} filters={filters} open={open} />
    </>
  )
}
