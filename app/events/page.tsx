"use client"

import { Suspense, useEffect, useRef, useState } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { Check, ChevronDown, ListFilter, RotateCw, Search } from "lucide-react"

import { EventDetails } from "@/app/events/event-details"
import { SendAgain } from "@/app/events/send-again"
import { PillTab } from "@/components/pill-tab"
import { Button, buttonVariants } from "@/components/ui/button"
import {
  apps,
  resend,
  statuses,
  useEvents,
  type SampleEvent,
  type Status,
  type Target,
} from "@/lib/sample-events"
import { cn, focusRing } from "@/lib/utils"

const tabs = ["All", ...statuses] as const
const sources = ["Stripe", "Shopify", "GitHub"]

const statusColor: Record<Status, string> = {
  "Gave up": "text-failed-text",
  Retrying: "text-foreground",
  Delivered: "text-delivered-text",
}

// The address holds the open event, so the phone's back gesture closes it.
export default function EventsPage() {
  return (
    <Suspense fallback={<EventsLoading />}>
      <Events />
    </Suspense>
  )
}

function Events() {
  const events = useEvents()
  const openId = useSearchParams().get("event")
  const open = events.find(({ id }) => id === openId)
  const [tab, setTab] = useState<(typeof tabs)[number]>("All")
  const [source, setSource] = useState("")
  const [app, setApp] = useState("")
  const [query, setQuery] = useState("")
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [ticked, setTicked] = useState<string[]>([])
  const [confirming, setConfirming] = useState(false)
  const [notice, setNotice] = useState<string>()
  const searchRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    function focusSearch(event: KeyboardEvent) {
      if (event.key !== "/" || event.target === searchRef.current) return
      event.preventDefault()
      searchRef.current?.focus()
    }
    window.addEventListener("keydown", focusSearch)
    return () => window.removeEventListener("keydown", focusSearch)
  }, [])

  const shownApps = apps.filter(({ key }) => !app || key === app)
  // An event is only as good as its worst result among the apps shown.
  const statusOf = (event: SampleEvent) =>
    statuses.find((status) =>
      shownApps.some(({ key }) => event[key].status === status)
    )

  const matching = events.filter(
    (event) =>
      (!source || event.source === source) &&
      [event.customer, event.source, event.type, event.id]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase())
  )
  const inTab = (name: (typeof tabs)[number]) =>
    name === "All"
      ? matching
      : matching.filter((event) => statusOf(event) === name)
  const rows = inTab(tab)
  // Rows hidden by a filter are never resent by surprise.
  const selected = rows.filter(({ id }) => ticked.includes(id))

  // Only failed deliveries go out unasked. Accepted ones need a yes first.
  const accepted = selected.filter((event) => statusOf(event) === "Delivered")
  const targets: Target[] = selected.flatMap((event) =>
    shownApps
      .filter(
        ({ key }) => event[key].status === "Gave up" || accepted.includes(event)
      )
      .map(({ key }) => ({ id: event.id, app: key }))
  )
  const count = new Set(targets.map(({ id }) => id)).size

  function send() {
    resend(targets)
    setTicked([])
    setNotice(`Resent ${count} ${count === 1 ? "event" : "events"}`)
  }

  function clearFilters() {
    setTab("All")
    setSource("")
    setApp("")
    setQuery("")
  }

  if (events.length === 0) return <NoEventsYet />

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
            {tabs.map((name) => {
              const count = inTab(name).length
              return (
                <PillTab
                  key={name}
                  pressed={tab === name}
                  onClick={() => setTab(name)}
                  className={cn(
                    name === "Retrying" &&
                      count === 0 &&
                      tab !== name &&
                      "max-md:hidden"
                  )}
                >
                  {name}
                  <span className="font-normal text-muted-foreground tabular-nums">
                    {count}
                  </span>
                </PillTab>
              )
            })}
          </div>

          <div className="flex flex-col gap-2 md:flex-row md:flex-wrap @max-4xl:order-first">
            <div
              className={cn(
                "gap-2 max-md:order-last md:flex",
                filtersOpen ? "flex" : "hidden"
              )}
            >
              <Filter label="Source" value={source} onChange={setSource}>
                <option value="">All sources</option>
                {sources.map((name) => (
                  <option key={name}>{name}</option>
                ))}
              </Filter>
              <Filter label="App" value={app} onChange={setApp}>
                <option value="">All apps</option>
                {apps.map(({ key, name }) => (
                  <option key={key} value={key}>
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
                onChange={(event) => setQuery(event.target.value)}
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
          <div className="text-sm">
            <div
              aria-hidden
              className="hidden h-10 items-center gap-4 px-4 text-muted-foreground @4xl:flex"
            >
              <p className="ml-9 w-14">Arrived</p>
              <p className="w-68">Customer</p>
              <p className="w-72">Event</p>
              {shownApps.map(({ key, name, width }) => (
                <p key={key} className={width}>
                  {name}
                </p>
              ))}
            </div>

            <ul className="max-md:-mx-4">
              {rows.map((event) => {
                const checked = ticked.includes(event.id)
                const customer = event.customer ?? "No customer"
                const problems = shownApps.filter(
                  ({ key }) => event[key].status !== "Delivered"
                )
                return (
                  <li
                    key={event.id}
                    className={cn(
                      "relative grid grid-cols-[1.25rem_1fr_auto] gap-x-3 gap-y-1 border-t px-4 py-4 transition-colors duration-150 ease-out @4xl:flex @4xl:h-14 @4xl:items-center @4xl:gap-4 @4xl:py-0",
                      (checked || event.id === openId) && "bg-card"
                    )}
                  >
                    {/* The padding makes a 44 px touch target. */}
                    <label className="relative z-1 -m-3 grid size-11 shrink-0 place-items-center">
                      <input
                        type="checkbox"
                        aria-label={`Select ${customer}, ${event.source} ${event.type}, ${event.arrived}`}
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

                    <p className="font-mono tabular-nums @max-4xl:col-start-3 @max-4xl:row-start-1 @4xl:w-14">
                      {event.arrived}
                    </p>
                    <p
                      title={event.customer}
                      className={cn(
                        "@max-4xl:col-start-2 @max-4xl:row-start-1 @max-4xl:wrap-anywhere @4xl:w-68 @4xl:truncate",
                        event.customer ? "font-medium" : "text-muted-foreground"
                      )}
                    >
                      {/* The whole row opens the event. */}
                      <Link
                        id={event.id}
                        href={`/events?event=${event.id}`}
                        scroll={false}
                        aria-label={`${customer}, ${event.source} ${event.type}, ${event.arrived}`}
                        className="outline-none after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-primary"
                      >
                        {customer}
                      </Link>
                    </p>
                    <p className="font-mono @max-4xl:col-span-2 @max-4xl:col-start-2 @max-4xl:wrap-anywhere @4xl:w-72 @4xl:truncate">
                      {event.source} {event.type}
                    </p>

                    {shownApps.map(({ key, name, width }) => (
                      <p
                        key={key}
                        className={cn(
                          "hidden @4xl:block",
                          width,
                          statusColor[event[key].status]
                        )}
                      >
                        <span className="sr-only">{name}: </span>
                        {event[key].text}
                      </p>
                    ))}

                    <div className="col-span-2 col-start-2 @4xl:hidden">
                      {problems.map(({ key, name }) => (
                        <p key={key} className={statusColor[event[key].status]}>
                          {name}{" "}
                          {event[key].text.replace(/^./, (c) =>
                            c.toLowerCase()
                          )}
                        </p>
                      ))}
                      {problems.length === 0 && (
                        <p className="text-delivered-text">
                          Delivered to {app ? shownApps[0].name : "both apps"}
                        </p>
                      )}
                    </div>
                  </li>
                )
              })}
            </ul>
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
                disabled={count === 0}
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

      {open && <EventDetails key={open.id} event={open} />}
    </>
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

function EventsLoading() {
  return (
    <div className="flex flex-col gap-6">
      <Title />
      <p role="status" className="sr-only">
        Loading events
      </p>
      <div
        aria-hidden
        className="flex flex-col gap-4 md:flex-row md:justify-between"
      >
        <div className="h-12 rounded-sm bg-border md:order-last md:h-5 md:w-1/2" />
        <div className="h-11 w-3/4 rounded-sm bg-border md:h-5 md:w-3/8" />
      </div>
      <ul aria-hidden>
        {Array.from({ length: 8 }, (_, i) => (
          <li
            key={i}
            className="flex flex-col gap-2 border-t py-5 lg:h-14 lg:flex-row lg:items-center lg:gap-8 lg:px-4 lg:py-0"
          >
            <div className="h-3 w-1/2 rounded-sm bg-border lg:w-68" />
            <div className="h-3 w-2/3 rounded-sm bg-border lg:w-72" />
            <div className="h-3 w-1/3 rounded-sm bg-border lg:w-40" />
          </li>
        ))}
      </ul>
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
