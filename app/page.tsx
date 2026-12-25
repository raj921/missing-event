"use client"

import { useRef } from "react"
import { RotateCw } from "lucide-react"

import { OutageTimeline } from "@/components/outage-timeline"
import { Button } from "@/components/ui/button"
import { resend, useEvents } from "@/lib/sample-events"

// shortcut: sample data from the design, replace with a database query in plan 06.
const apps = [
  {
    name: "Orders App",
    status: "Working since 02:30",
    lastAnswer: "Last answer in 212 ms",
  },
  {
    name: "Analytics & Notifications App",
    status: "Working, not affected",
    lastAnswer: "Last answer in 88 ms",
  },
]

const caughtInOutage = 43

export default function Home() {
  const headingRef = useRef<HTMLHeadingElement>(null)
  const needsYou = useEvents().filter(
    ({ orders }) => orders.status === "Gave up"
  )
  const count = needsYou.length
  const events = count === 1 ? "event" : "events"

  function resendAll() {
    resend(needsYou.map(({ id }) => ({ id, app: "orders" })))
    // The button goes away, so move to the headline that says what happened.
    headingRef.current?.focus()
  }

  return (
    <div className="flex flex-col gap-8 md:gap-12">
      <section className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between md:gap-8">
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="text-headline-phone font-light outline-none md:text-headline"
        >
          {count
            ? "Orders App was down 20 minutes."
            : "Everything was delivered."}
          <span className="block">
            {count
              ? `${count} ${events} ${count === 1 ? "needs" : "need"} you.`
              : "Nothing needs you."}
          </span>
        </h1>
        <p className="tracking-[0.015em] text-muted-foreground md:w-60 md:shrink-0">
          {count
            ? `The other ${caughtInOutage - count} were delivered. Nothing was lost.`
            : "150 events since yesterday, to both apps."}
        </p>
      </section>

      {count > 0 && (
        <section
          aria-labelledby="needs-you"
          className="rounded-panel bg-card px-5 pt-6 pb-2 md:px-8"
        >
          <div className="flex flex-col gap-4 pb-6 md:flex-row md:items-center md:justify-between">
            <div className="flex flex-col gap-1">
              <h2
                id="needs-you"
                className="text-xl/7 font-light md:text-2xl md:tracking-[-0.01em]"
              >
                Needs you
              </h2>
              <p className="tracking-[0.015em] text-muted-foreground">
                Add the missing SKUs to Orders App, then resend.
              </p>
            </div>
            <Button
              onClick={resendAll}
              className="h-12 gap-2 bg-clip-border px-7 text-base tracking-[0.015em]"
            >
              <RotateCw aria-hidden strokeWidth={1.5} />
              Resend {count} {events}
            </Button>
          </div>

          <ul>
            {needsYou.map((event) => (
              <li
                key={event.id}
                className="grid grid-cols-[1fr_auto] gap-x-2 gap-y-1 border-t py-4 text-sm lg:grid-cols-[18rem_19rem_1fr_auto] lg:items-center lg:gap-x-4"
              >
                <div className="min-w-0">
                  <p className="font-medium wrap-anywhere lg:text-base lg:tracking-[0.015em]">
                    {event.customer}
                  </p>
                  <p className="text-muted-foreground">
                    {event.summary}, arrived {event.arrived}
                  </p>
                </div>
                <p className="hidden font-mono lg:block">
                  {event.source} {event.type}
                </p>
                <p className="order-last col-span-2 font-mono wrap-anywhere lg:order-0 lg:col-span-1">
                  {event.orders.tries[0].code}: {event.orders.problem}
                </p>
                <p className="font-medium text-failed-text tabular-nums">
                  {event.orders.text}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {count > 0 && <OutageTimeline />}

      <section aria-labelledby="your-apps" className="mt-4 flex flex-col gap-6">
        <h2
          id="your-apps"
          className="text-xl/7 font-light md:text-2xl md:tracking-[-0.01em]"
        >
          Your apps now
        </h2>
        <ul>
          {apps.map((app) => (
            <li
              key={app.name}
              className="grid gap-y-1 border-t py-4 tracking-[0.015em] lg:grid-cols-[21rem_20rem_1fr] lg:py-5"
            >
              <p className="font-medium">{app.name}</p>
              <p className="text-delivered-text">{app.status}</p>
              <p className="text-sm text-muted-foreground tabular-nums lg:text-base">
                {app.lastAnswer}
              </p>
            </li>
          ))}
        </ul>
      </section>

      {count === 0 && (
        <section
          aria-labelledby="last-outage"
          className="mt-4 flex flex-col gap-6"
        >
          <h2
            id="last-outage"
            className="text-xl/7 font-light md:text-2xl md:tracking-[-0.01em]"
          >
            Last outage
          </h2>
          <div className="grid gap-y-1 border-t py-4 tracking-[0.015em] lg:grid-cols-[21rem_20rem_1fr] lg:py-5">
            <p className="font-medium">Orders App, 25 December</p>
            <p>Down 20 minutes, 02:10 to 02:30</p>
            <p className="text-sm text-muted-foreground lg:text-base">
              All {caughtInOutage} events delivered
            </p>
          </div>
        </section>
      )}
    </div>
  )
}
