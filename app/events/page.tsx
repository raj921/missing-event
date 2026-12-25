"use client"

import { useEffect, useRef, useState } from "react"
import { Check, ChevronDown, ListFilter, RotateCw, Search } from "lucide-react"

import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

const statuses = ["Gave up", "Retrying", "Delivered"] as const
type Status = (typeof statuses)[number]
type Result = { status: Status; text: string }

const tabs = ["All", ...statuses] as const
const sources = ["Stripe", "Shopify", "GitHub"]
const apps = [
  { key: "orders", name: "Orders App", width: "lg:w-48" },
  { key: "analytics", name: "Analytics App", width: "lg:w-40" },
] as const

const delivered: Result = { status: "Delivered", text: "Delivered" }

// Failed events come first, then newest.
// shortcut: sample data from the design, replace with a database query in plan 06.
const events: {
  id: string
  arrived: string
  customer?: string
  source: string
  type: string
  orders: Result
  analytics: Result
}[] = [
  {
    id: "evt_1001",
    arrived: "02:14",
    customer: "maya.lindqvist@example.com",
    source: "Stripe",
    type: "payment_intent.succeeded",
    orders: { status: "Gave up", text: "Gave up 03:12" },
    analytics: delivered,
  },
  {
    id: "evt_1002",
    arrived: "02:21",
    customer: "t.okafor@example.com",
    source: "Shopify",
    type: "orders/paid",
    orders: { status: "Gave up", text: "Gave up 03:18" },
    analytics: delivered,
  },
  {
    id: "evt_1008",
    arrived: "08:41",
    customer: "sara.jensen@example.com",
    source: "Shopify",
    type: "orders/paid",
    orders: delivered,
    analytics: delivered,
  },
  {
    id: "evt_1007",
    arrived: "08:36",
    source: "GitHub",
    type: "push",
    orders: delivered,
    analytics: delivered,
  },
  {
    id: "evt_1006",
    arrived: "08:22",
    customer: "m.rossi@example.com",
    source: "Stripe",
    type: "charge.refunded",
    orders: delivered,
    analytics: delivered,
  },
  {
    id: "evt_1005",
    arrived: "08:07",
    source: "GitHub",
    type: "deployment_status",
    orders: delivered,
    analytics: delivered,
  },
  {
    id: "evt_1004",
    arrived: "07:58",
    customer: "alexandria.montgomery-whitfield@example.com",
    source: "Shopify",
    type: "orders/updated",
    orders: delivered,
    analytics: delivered,
  },
  {
    id: "evt_1003",
    arrived: "02:28",
    customer: "j.chen@example.com",
    source: "Stripe",
    type: "payment_intent.succeeded",
    orders: { status: "Delivered", text: "Delivered on 5th try" },
    analytics: delivered,
  },
]

const statusColor: Record<Status, string> = {
  "Gave up": "text-failed-text",
  Retrying: "text-foreground",
  Delivered: "text-delivered-text",
}

const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"

export default function Events() {
  const [tab, setTab] = useState<(typeof tabs)[number]>("All")
  const [source, setSource] = useState("")
  const [app, setApp] = useState("")
  const [query, setQuery] = useState("")
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [ticked, setTicked] = useState<string[]>([])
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
  const statusOf = (event: (typeof events)[number]) =>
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

  function clearFilters() {
    setTab("All")
    setSource("")
    setApp("")
    setQuery("")
  }

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-headline-phone font-light md:text-headline">
        Events
      </h1>

      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div role="group" aria-label="Status" className="flex flex-wrap gap-1">
          {tabs.map((name) => {
            const count = inTab(name).length
            return (
              <button
                key={name}
                type="button"
                aria-pressed={tab === name}
                onClick={() => setTab(name)}
                className={cn(
                  "flex h-11 items-center gap-2 rounded-full px-4 text-sm transition-colors duration-150 ease-out md:h-10",
                  tab === name ? "bg-card font-medium" : "hover:bg-card",
                  name === "Retrying" &&
                    count === 0 &&
                    tab !== name &&
                    "max-md:hidden",
                  focusRing
                )}
              >
                {name}
                <span className="font-normal text-muted-foreground tabular-nums">
                  {count}
                </span>
              </button>
            )
          })}
        </div>

        <div className="flex flex-col gap-2 max-lg:order-first md:flex-row">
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
            className="hidden h-10 items-center gap-4 px-4 text-muted-foreground lg:flex"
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
                    "grid grid-cols-[1.25rem_1fr_auto] gap-x-3 gap-y-1 border-t px-4 py-4 transition-colors duration-150 ease-out lg:flex lg:h-14 lg:items-center lg:gap-4 lg:py-0",
                    checked && "bg-card"
                  )}
                >
                  {/* The padding makes a 44 px touch target. */}
                  <label className="-m-3 grid size-11 shrink-0 place-items-center">
                    <input
                      type="checkbox"
                      aria-label={`Select ${customer}, ${event.source} ${event.type}, ${event.arrived}`}
                      checked={checked}
                      onChange={() =>
                        setTicked(
                          checked
                            ? ticked.filter((id) => id !== event.id)
                            : [...ticked, event.id]
                        )
                      }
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

                  <p className="font-mono tabular-nums max-lg:col-start-3 max-lg:row-start-1 lg:w-14">
                    {event.arrived}
                  </p>
                  <p
                    title={event.customer}
                    className={cn(
                      "max-lg:col-start-2 max-lg:row-start-1 max-lg:wrap-anywhere lg:w-68 lg:truncate",
                      event.customer ? "font-medium" : "text-muted-foreground"
                    )}
                  >
                    {customer}
                  </p>
                  <p className="font-mono max-lg:col-span-2 max-lg:col-start-2 max-lg:wrap-anywhere lg:w-72 lg:truncate">
                    {event.source} {event.type}
                  </p>

                  {shownApps.map(({ key, name, width }) => (
                    <p
                      key={key}
                      className={cn(
                        "hidden lg:block",
                        width,
                        statusColor[event[key].status]
                      )}
                    >
                      <span className="sr-only">{name}: </span>
                      {event[key].text}
                    </p>
                  ))}

                  <div className="col-span-2 col-start-2 lg:hidden">
                    {problems.map(({ key, name }) => (
                      <p key={key} className={statusColor[event[key].status]}>
                        {name}{" "}
                        {event[key].text.replace(/^./, (c) => c.toLowerCase())}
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

      {selected.length > 0 && (
        <div className="sticky bottom-[calc(4rem+env(safe-area-inset-bottom))] flex items-center gap-4 border-t bg-background px-4 py-3 max-md:-mx-4 md:bottom-6 md:rounded-panel md:border md:border-input md:pr-3 md:pl-6">
          <p className="font-medium tabular-nums">{selected.length} selected</p>
          <button
            type="button"
            onClick={() => setTicked([])}
            className={cn(
              "h-11 rounded-full text-muted-foreground hover:text-foreground",
              focusRing
            )}
          >
            Clear
          </button>
          {/* shortcut: does nothing yet, connect to the resend API in plan 06. */}
          <Button className="ml-auto h-11 gap-2 bg-clip-border px-6 text-base">
            <RotateCw aria-hidden strokeWidth={1.5} />
            <span>
              Resend {selected.length}
              <span className="max-md:sr-only">
                {selected.length === 1 ? " event" : " events"}
              </span>
            </span>
          </Button>
        </div>
      )}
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
          "field-sizing-content h-11 appearance-none rounded-full border bg-background pr-10 pl-4 text-sm transition-colors duration-150 ease-out hover:bg-card md:h-10",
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
