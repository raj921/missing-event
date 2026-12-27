"use client"

import { useEffect, useRef, useState, useTransition } from "react"
import Link from "next/link"
import { useRouter, useSearchParams } from "next/navigation"
import { Check, ChevronDown, ListFilter, RotateCw, Search } from "lucide-react"

import { EventPanel } from "@/app/events/event-details"
import { SendAgain } from "@/app/events/send-again"
import { PillTab } from "@/components/pill-tab"
import { Button, buttonVariants } from "@/components/ui/button"
import { resend } from "@/lib/call-api"
import type { App } from "@/lib/data/apps"
import type {
  EventDetails,
  EventFilters,
  EventRow,
  getEvents,
} from "@/lib/data/events"
import { MAX_SHOWN, nextShown } from "@/lib/event-paging"
import { useClock } from "@/lib/use-clock"
import { cn, focusRing } from "@/lib/utils"
import {
  deliveryText,
  plural,
  statuses,
  statusSlugs,
  type Status,
} from "@/lib/words"

const sources = ["Stripe", "Shopify", "GitHub"]

const statusColor: Record<Status, string> = {
  "Gave up": "text-failed-text",
  Retrying: "text-foreground",
  Sending: "text-muted-foreground",
  Delivered: "text-delivered-text",
}

type Page = Awaited<ReturnType<typeof getEvents>>

export function Events({
  events: { now, total, counts, rows },
  apps,
  filters,
  open,
}: {
  events: Page
  apps: App[]
  filters: EventFilters
  open: EventDetails | null
}) {
  const router = useRouter()
  const params = useSearchParams()
  const clock = useClock(now)
  const [loading, startLoading] = useTransition()
  const [query, setQuery] = useState(filters.query)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [ticked, setTicked] = useState<string[]>([])
  const [confirming, setConfirming] = useState(false)
  const [sending, setSending] = useState(false)
  const [notice, setNotice] = useState<string>()
  const searchRef = useRef<HTMLInputElement>(null)
  const typing = useRef<ReturnType<typeof setTimeout>>(undefined)

  /** This page's address with some of its settings changed. Empty ones go away. */
  function address(changes: Record<string, string>) {
    const next = new URLSearchParams(params)
    for (const [name, value] of Object.entries(changes)) {
      if (value) next.set(name, value)
      else next.delete(name)
    }
    return next.size ? `/events?${next}` : "/events"
  }

  function filter(changes: Record<string, string>) {
    // Takes along a search still waiting for the typing to stop.
    clearTimeout(typing.current)
    const next = address({ show: "", q: query.trim(), ...changes })
    startLoading(() => router.replace(next, { scroll: false }))
  }

  function search(text: string) {
    setQuery(text)
    clearTimeout(typing.current)
    typing.current = setTimeout(() => filter({ q: text.trim() }), 250)
  }

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target as HTMLElement
      if (event.metaKey || event.ctrlKey || event.altKey) return
      if (target.matches("input[type=text], select")) return
      if (event.key === "/") {
        event.preventDefault()
        searchRef.current?.focus()
      }
      const step = { j: 1, k: -1 }[event.key]
      if (step) {
        const links = [
          ...document.querySelectorAll<HTMLElement>("[data-event-link]"),
        ]
        const index = links.indexOf(target)
        links[index < 0 ? 0 : index + step]?.focus()
      }
    }
    // A waiting search must not undo the link someone just followed.
    function onClick(event: MouseEvent) {
      if ((event.target as Element).closest("a")) clearTimeout(typing.current)
    }
    window.addEventListener("keydown", onKey)
    window.addEventListener("click", onClick, true)
    return () => {
      clearTimeout(typing.current)
      window.removeEventListener("keydown", onKey)
      window.removeEventListener("click", onClick, true)
    }
  }, [])

  const { rank, appId, source, limit } = filters
  const matching = rank < 0 ? counts.all : counts.byStatus[rank]
  const more = nextShown(limit, matching)
  const shownApps = apps.filter(({ id }) => !appId || id === appId)
  const shownIn = (event: EventRow) =>
    event.deliveries.filter((delivery) => !appId || delivery.appId === appId)
  // Rows hidden by a filter are never resent by surprise.
  const selected = rows.filter(({ id }) => ticked.includes(id))

  // Only failed deliveries go out unasked. Accepted ones need a yes first.
  const accepted = selected.filter((event) =>
    shownIn(event).every(({ status }) => status === "Delivered")
  )
  const targets = selected.flatMap((event) =>
    shownIn(event).filter(
      ({ status }) => status === "Gave up" || accepted.includes(event)
    )
  )
  const count = selected.filter((event) =>
    shownIn(event).some((delivery) => targets.includes(delivery))
  ).length

  async function send() {
    setSending(true)
    const { data, error } = await resend({
      deliveryIds: targets.map(({ id }) => id),
      includeDelivered: accepted.length > 0,
    })
    setSending(false)
    if (data) {
      const sent = selected.filter((event) =>
        event.deliveries.some(({ id }) => data.resent.includes(id))
      ).length
      setTicked([])
      setNotice(`Resending ${plural(sent, "event")}`)
    } else {
      setNotice(error)
    }
    router.refresh()
  }

  function clearFilters() {
    setQuery("")
    filter({ status: "", source: "", app: "", q: "" })
  }

  const tabs = [
    { name: "All", slug: "", rank: -1, count: counts.all },
    ...statuses.map((name, i) => ({
      name,
      slug: statusSlugs[i],
      rank: i,
      count: counts.byStatus[i],
    })),
  ]

  if (total === 0) return <NoEventsYet />

  return (
    <>
      <div
        className={cn(
          "@container flex flex-col gap-6",
          // Beside the list from lg up, over it below that.
          open &&
            "max-lg:invisible lg:mr-[calc(41.5rem-max(1rem,(100vw-68rem)/2))]"
        )}
      >
        <Title />

        <div className="flex flex-col gap-4 @4xl:flex-row @4xl:items-center @4xl:justify-between">
          <div
            role="group"
            aria-label="Status"
            className="flex flex-wrap gap-1"
          >
            {tabs.map((tab) => (
              <PillTab
                key={tab.name}
                pressed={tab.rank === rank}
                onClick={() => filter({ status: tab.slug })}
                className={cn(
                  tab.count === 0 &&
                    tab.rank !== rank &&
                    {
                      Sending: "hidden",
                      Retrying: "max-md:hidden",
                    }[tab.name]
                )}
              >
                {tab.name}
                <span className="font-normal text-muted-foreground tabular-nums">
                  {tab.count.toLocaleString("en-US")}
                </span>
              </PillTab>
            ))}
          </div>

          <div className="flex flex-col gap-2 md:flex-row md:flex-wrap @max-4xl:order-first">
            <div
              className={cn(
                "gap-2 max-md:order-last md:flex",
                filtersOpen ? "flex" : "hidden"
              )}
            >
              <Filter
                label="Source"
                value={source}
                onChange={(value) => filter({ source: value })}
              >
                <option value="">All sources</option>
                {sources.map((name) => (
                  <option key={name} value={name.toLowerCase()}>
                    {name}
                  </option>
                ))}
              </Filter>
              <Filter
                label="App"
                value={appId ? String(appId) : ""}
                onChange={(value) => filter({ app: value })}
              >
                <option value="">All apps</option>
                {apps.map(({ id, name }) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </Filter>
            </div>

            <div className="relative md:w-66">
              <Search
                aria-hidden
                className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-muted-foreground"
                strokeWidth={1.5}
              />
              <input
                ref={searchRef}
                type="text"
                aria-label="Search events"
                aria-keyshortcuts="/"
                placeholder="Customer, type or ID"
                value={query}
                onChange={(event) => search(event.target.value)}
                className={cn(
                  "h-12 w-full rounded-md border border-input bg-transparent pr-12 pl-10 placeholder:text-muted-foreground md:h-10 md:text-sm",
                  focusRing
                )}
              />
              <kbd
                aria-hidden
                className="pointer-events-none absolute top-1/2 right-4 hidden -translate-y-1/2 font-mono text-sm text-muted-foreground md:block"
              >
                /
              </kbd>
              <button
                type="button"
                aria-label="Filters"
                aria-expanded={filtersOpen}
                onClick={() => setFiltersOpen(!filtersOpen)}
                className={cn(
                  "absolute top-0.5 right-0.5 grid size-11 place-items-center rounded-md md:hidden",
                  focusRing
                )}
              >
                <ListFilter aria-hidden className="size-4" strokeWidth={1.5} />
              </button>
            </div>
          </div>
        </div>

        {rows.length === 0 ? (
          <div className="flex flex-col items-start gap-4 rounded-panel bg-card px-5 py-8 md:px-8">
            <p>No events match these filters.</p>
            <Button
              variant="outline"
              className="h-11 px-5"
              onClick={clearFilters}
            >
              Clear filters
            </Button>
          </div>
        ) : (
          <div className="text-sm" aria-busy={loading}>
            <div
              aria-hidden
              className="hidden h-10 items-center gap-4 px-4 text-muted-foreground @4xl:flex"
            >
              <p className="ml-9 w-24 shrink-0">Arrived</p>
              <p className="flex-5">Customer</p>
              <p className="flex-6">Event</p>
              {shownApps.map(({ id, name }) => (
                <p key={id} title={name} className="min-w-0 flex-4 truncate">
                  {name}
                </p>
              ))}
            </div>

            <ul className="max-md:-mx-4">
              {rows.map((event) => {
                const checked = ticked.includes(event.id)
                const customer = event.customer ?? "No customer"
                const arrived = clock.when(event.at)
                const deliveries = shownApps.map((app) => ({
                  app,
                  delivery: event.deliveries.find(
                    (delivery) => delivery.appId === app.id
                  ),
                }))
                const problems = deliveries.filter(
                  ({ delivery }) => delivery && delivery.status !== "Delivered"
                )
                return (
                  <li
                    key={event.id}
                    className={cn(
                      "relative grid grid-cols-[1.25rem_1fr_auto] gap-x-3 gap-y-1 border-t px-4 py-4 transition-colors duration-150 ease-out @4xl:flex @4xl:h-14 @4xl:items-center @4xl:gap-4 @4xl:py-0",
                      (checked || event.id === open?.id) && "bg-card"
                    )}
                  >
                    {/* The padding makes a 44 px touch target. */}
                    <label className="relative z-1 -m-3 grid size-11 shrink-0 place-items-center">
                      <input
                        type="checkbox"
                        aria-label={`Select ${customer}, ${event.source} ${event.type}, ${arrived}`}
                        checked={checked}
                        onChange={() => {
                          setNotice(undefined)
                          setTicked(
                            checked
                              ? ticked.filter((id) => id !== event.id)
                              : [...ticked, event.id]
                          )
                        }}
                        className={cn(
                          "peer col-start-1 row-start-1 size-5 appearance-none rounded-sm border border-input checked:border-primary checked:bg-primary",
                          focusRing
                        )}
                      />
                      <Check
                        aria-hidden
                        className="pointer-events-none invisible col-start-1 row-start-1 size-3.5 text-primary-foreground peer-checked:visible"
                        strokeWidth={2}
                      />
                    </label>

                    <p className="font-mono tabular-nums @max-4xl:col-start-3 @max-4xl:row-start-1 @4xl:w-24 @4xl:shrink-0">
                      {arrived}
                    </p>
                    <p
                      title={event.customer ?? undefined}
                      className={cn(
                        "@max-4xl:col-start-2 @max-4xl:row-start-1 @max-4xl:wrap-anywhere @4xl:min-w-0 @4xl:flex-5 @4xl:truncate",
                        event.customer ? "font-medium" : "text-muted-foreground"
                      )}
                    >
                      {/* The whole row opens the event. */}
                      <Link
                        id={`event-${event.id}`}
                        data-event-link
                        href={address({ event: event.id })}
                        prefetch={false}
                        scroll={false}
                        aria-label={`${customer}, ${event.source} ${event.type}, ${arrived}`}
                        className="outline-none after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-primary"
                      >
                        {customer}
                      </Link>
                    </p>
                    <p className="font-mono @max-4xl:col-span-2 @max-4xl:col-start-2 @max-4xl:wrap-anywhere @4xl:min-w-0 @4xl:flex-6 @4xl:truncate">
                      {event.source} {event.type}
                    </p>

                    {deliveries.map(({ app, delivery }) => (
                      <p
                        key={app.id}
                        className={cn(
                          "hidden min-w-0 flex-4 tabular-nums @4xl:block",
                          delivery
                            ? statusColor[delivery.status]
                            : "text-muted-foreground"
                        )}
                      >
                        <span className="sr-only">{app.name}: </span>
                        {delivery
                          ? deliveryText(delivery, now, clock.when)
                          : "Not sent"}
                      </p>
                    ))}

                    <div className="col-span-2 col-start-2 @4xl:hidden">
                      {problems.map(({ app, delivery }) => {
                        const status = deliveryText(delivery!, now, clock.when)
                        return (
                          <p
                            key={app.id}
                            className={statusColor[delivery!.status]}
                          >
                            {app.name}:{" "}
                            {status[0].toLowerCase() + status.slice(1)}
                          </p>
                        )
                      })}
                      {problems.length === 0 && (
                        <DeliveredTo
                          names={deliveries
                            .filter(({ delivery }) => delivery)
                            .map(({ app }) => app.name)}
                        />
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
            {more && (
              <Link
                href={address({ show: String(more) })}
                prefetch={false}
                scroll={false}
                replace
                className={cn(
                  "flex h-14 items-center border-t font-medium @4xl:px-4",
                  focusRing
                )}
              >
                Show 50 more
              </Link>
            )}
            {!more && matching > limit && (
              <p className="border-t px-4 py-4 text-muted-foreground">
                These are the first {MAX_SHOWN.toLocaleString("en-US")}. Search
                or filter to find the rest.
              </p>
            )}
          </div>
        )}

        {(selected.length > 0 || notice) && (
          <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] z-2 flex items-center gap-4 border-t bg-background px-4 py-3 max-md:-mx-4 md:bottom-6 md:rounded-panel md:border md:border-input md:pr-3 md:pl-6">
            <p role="status" className="font-medium tabular-nums">
              {notice ?? `${selected.length} selected`}
            </p>
            <button
              type="button"
              onClick={() => {
                setTicked([])
                setNotice(undefined)
              }}
              className={cn(
                "h-11 min-w-11 rounded-full text-muted-foreground hover:text-foreground",
                focusRing
              )}
            >
              Clear
            </button>
            {!notice && (
              <Button
                disabled={count === 0 || sending}
                onClick={() =>
                  accepted.length > 0 ? setConfirming(true) : send()
                }
                className="ml-auto h-11 gap-2 bg-clip-border px-6 text-base max-md:h-12"
              >
                <RotateCw aria-hidden strokeWidth={1.5} />
                <span>
                  Resend {count}
                  <span className="max-md:sr-only">
                    {count === 1 ? " event" : " events"}
                  </span>
                </span>
              </Button>
            )}
          </div>
        )}
      </div>

      {confirming && (
        <SendAgain
          title={
            count === 1 ? "Send this one again?" : `Send ${count} events again?`
          }
          onConfirm={send}
          onClose={() => setConfirming(false)}
        >
          {accepted.length === 1
            ? "1 event was already accepted."
            : `${accepted.length} events were already accepted.`}{" "}
          If an app doesn’t check for repeats, a customer could get a second
          order.
        </SendAgain>
      )}

      {open && (
        <EventPanel
          key={open.id}
          event={open}
          apps={apps}
          now={now}
          closeHref={address({ event: "" })}
        />
      )}
    </>
  )
}

function DeliveredTo({ names }: { names: string[] }) {
  if (names.length === 0)
    return <p className="text-muted-foreground">Not sent to any app</p>
  return (
    <p className="text-delivered-text">
      Delivered to{" "}
      {names.length === 1
        ? names[0]
        : names.length === 2
          ? "both apps"
          : `all ${names.length} apps`}
    </p>
  )
}

function Title() {
  return (
    <h1 className="text-headline-phone font-light md:text-headline">Events</h1>
  )
}

function NoEventsYet() {
  return (
    <div className="flex flex-col gap-6">
      <Title />
      <div className="flex flex-col items-start gap-5 rounded-panel bg-card p-5 md:p-8">
        <div className="flex max-w-120 flex-col gap-1">
          <h2 className="text-xl/7 font-light md:text-2xl md:tracking-[-0.01em]">
            No events yet
          </h2>
          <p className="tracking-[0.015em] text-muted-foreground">
            Point Stripe, Shopify or GitHub at your webhook address, and each
            event shows up here the moment it arrives. Or send a test one now.
          </p>
        </div>
        <Link
          href="/simulator"
          className={cn(
            buttonVariants(),
            "h-12 bg-clip-border px-7 text-base max-md:w-full"
          )}
        >
          Send a test event
        </Link>
      </div>
    </div>
  )
}

function Filter({
  label,
  value,
  onChange,
  children,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  children: React.ReactNode
}) {
  return (
    <div className="relative">
      <select
        aria-label={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className={cn(
          "field-sizing-content h-11 appearance-none rounded-full border bg-background pr-10 pl-4 text-base transition-colors duration-150 ease-out hover:bg-card md:h-10 md:text-sm",
          focusRing
        )}
      >
        {children}
      </select>
      <ChevronDown
        aria-hidden
        className="pointer-events-none absolute top-1/2 right-4 size-4 -translate-y-1/2"
        strokeWidth={1.5}
      />
    </div>
  )
}
