import { RotateCw } from "lucide-react"

import { OutageTimeline } from "@/components/outage-timeline"
import { Button } from "@/components/ui/button"

// shortcut: sample data from the design, replace with a database query in plan 06.
const needsYou = [
  {
    customer: "maya.lindqvist@example.com",
    detail: "$84.00 payment, arrived 02:14",
    type: "Stripe payment_intent.succeeded",
    error: "500: SKU TEE-BLK-M not found",
    gaveUpAt: "03:12",
  },
  {
    customer: "t.okafor@example.com",
    detail: "$129.50 order, arrived 02:21",
    type: "Shopify orders/paid",
    error: "500: SKU TEE-BLK-L not found",
    gaveUpAt: "03:18",
  },
]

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

export default function Home() {
  return (
    <div className="flex flex-col gap-8 md:gap-12">
      <section className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between md:gap-8">
        <h1 className="text-headline-phone font-light md:text-headline">
          Orders App was down 20 minutes.
          <span className="block">2 events need you.</span>
        </h1>
        <p className="tracking-[0.015em] text-muted-foreground md:w-60 md:shrink-0">
          The other 41 were delivered by 02:41. Nothing was lost.
        </p>
      </section>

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
          <Button className="h-12 gap-2 bg-clip-border px-7 text-base tracking-[0.015em]">
            <RotateCw aria-hidden strokeWidth={1.5} />
            Resend {needsYou.length} events
          </Button>
        </div>

        <ul>
          {needsYou.map((event) => (
            <li
              key={event.customer}
              className="grid grid-cols-[1fr_auto] gap-x-2 gap-y-1 border-t py-4 text-sm lg:grid-cols-[18rem_19rem_1fr_auto] lg:items-center lg:gap-x-4"
            >
              <div className="min-w-0">
                <p className="font-medium wrap-anywhere lg:text-base lg:tracking-[0.015em]">
                  {event.customer}
                </p>
                <p className="text-muted-foreground">{event.detail}</p>
              </div>
              <p className="hidden font-mono lg:block">{event.type}</p>
              <p className="order-last col-span-2 font-mono wrap-anywhere lg:order-none lg:col-span-1">
                {event.error}
              </p>
              <p className="font-medium text-failed-text tabular-nums">
                Gave up {event.gaveUpAt}
              </p>
            </li>
          ))}
        </ul>
      </section>

      <OutageTimeline />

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
    </div>
  )
}
