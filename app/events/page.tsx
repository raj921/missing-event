import { Events } from "@/app/events/events"
import { Refresh } from "@/components/refresh"
import { getApps } from "@/lib/data/apps"
import {
  getEventDetails,
  getEvents,
  type EventFilters,
} from "@/lib/data/events"
import { readShown } from "@/lib/event-paging"
import { statusSlugs } from "@/lib/words"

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
  const appId = Number(read("app"))
  const filters: EventFilters = {
    rank: statusSlugs.indexOf(read("status")),
    source: read("source"),
    // The largest id the column can hold.
    appId:
      Number.isInteger(appId) && appId > 0 && appId <= 2_147_483_647
        ? appId
        : 0,
    query: read("q"),
    limit: readShown(read("show")),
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
