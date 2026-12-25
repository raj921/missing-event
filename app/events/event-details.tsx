import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowLeft, ChevronDown, RotateCw, X } from "lucide-react"

import { SendAgain } from "@/app/events/send-again"
import { PillTab } from "@/components/pill-tab"
import { Button } from "@/components/ui/button"
import {
  apps,
  resend,
  type AppKey,
  type Delivery,
  type SampleEvent,
} from "@/lib/sample-events"
import { cn, focusRing } from "@/lib/utils"

const minutes = (time: string) =>
  Number(time.slice(0, 2)) * 60 + Number(time.slice(3))

function triesTitle(tries: Delivery["tries"]) {
  if (tries.length === 1) return "1 try"
  const day = 24 * 60
  const span =
    (minutes(tries[0].at) - minutes(tries[tries.length - 1].at) + day) % day
  const length =
    span >= 120
      ? `${Math.round(span / 60)} hours`
      : `${span} minute${span === 1 ? "" : "s"}`
  return `${tries.length} tries in ${length}`
}

// shortcut: made-up headers, show the stored ones in plan 06.
const headersOf = (event: SampleEvent) => ({
  "content-type": "application/json",
  ...{
    Stripe: { "stripe-signature": "t=1766628840,v1=5257a869e7ecebeda32affa6" },
    Shopify: { "x-shopify-topic": event.type },
    GitHub: { "x-github-event": event.type },
  }[event.source],
})

export function EventDetails({ event }: { event: SampleEvent }) {
  const router = useRouter()
  const [appKey, setAppKey] = useState<AppKey>(
    () =>
      apps.find(({ key }) => event[key].status !== "Delivered")?.key ?? "orders"
  )
  const [confirming, setConfirming] = useState(false)
  const [copyLabel, setCopyLabel] = useState("Copy")
  const headingRef = useRef<HTMLHeadingElement>(null)

  // Focus moves in on open and back to the event's row on close.
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true })
    return () =>
      document.getElementById(event.id)?.focus({ preventScroll: true })
  }, [event.id])

  useEffect(() => {
    function closeOnEscape(key: KeyboardEvent) {
      if (key.key === "Escape" && !document.querySelector("dialog[open]"))
        router.replace("/events", { scroll: false })
    }
    window.addEventListener("keydown", closeOnEscape)
    return () => window.removeEventListener("keydown", closeOnEscape)
  }, [router])

  const app = apps.find(({ key }) => key === appKey)!
  const { status, problem, tries } = event[appKey]
  const answered = tries.filter(({ code }) => code)
  const refused = tries.filter(({ code }) => !code)
  const body = JSON.stringify(
    { id: event.id, type: event.type, data: event.data },
    null,
    2
  )

  function send() {
    resend([{ id: event.id, app: appKey }])
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(body)
      setCopyLabel("Copied")
    } catch {
      setCopyLabel("Copy blocked by the browser")
    }
  }

  return (
    <section
      id="event-details"
      aria-labelledby="event-title"
      className="fixed inset-x-0 top-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] flex flex-col bg-background md:top-16 md:bottom-0 lg:left-auto lg:w-160 lg:border-t lg:border-l"
    >
      <div className="flex-1 overflow-y-auto overscroll-contain px-4 pb-8 lg:px-8">
        <Link
          href="/events"
          replace
          scroll={false}
          className={cn(
            "mt-2.5 mb-4 inline-flex h-11 items-center gap-2 rounded-full pr-4 font-medium lg:hidden",
            focusRing
          )}
        >
          <ArrowLeft aria-hidden className="size-4" strokeWidth={1.5} />
          Events
        </Link>

        <div className="flex items-start justify-between gap-4 lg:pt-6">
          <div className="min-w-0">
            <h2
              ref={headingRef}
              id="event-title"
              tabIndex={-1}
              className="text-xl/7 font-light wrap-anywhere outline-none md:text-2xl md:tracking-[-0.01em]"
            >
              {event.customer ?? "No customer"}
            </h2>
            <p className="tracking-[0.015em] wrap-anywhere text-muted-foreground">
              {event.summary ?? `${event.source} ${event.type}`}, arrived{" "}
              {event.arrived}
            </p>
          </div>
          <Link
            href="/events"
            replace
            scroll={false}
            aria-label="Close"
            className={cn(
              "hidden h-10 shrink-0 items-center gap-3 rounded-full font-mono text-sm text-muted-foreground lg:flex",
              focusRing
            )}
          >
            Esc
            <X aria-hidden className="size-4" strokeWidth={1.5} />
          </Link>
        </div>

        <div role="group" aria-label="App" className="mt-6 flex flex-wrap">
          {apps.map(({ key, name }) => (
            <PillTab
              key={key}
              pressed={key === appKey}
              onClick={() => setAppKey(key)}
            >
              <span>
                {name.replace(" App", "")}
                <span className="max-md:sr-only"> App</span>
              </span>
              <span
                className={cn(
                  "font-normal",
                  event[key].status === "Gave up" && "text-failed-text",
                  event[key].status === "Delivered" && "text-delivered-text"
                )}
              >
                {event[key].status}
              </span>
            </PillTab>
          ))}
        </div>

        <div className="mt-6 rounded-panel bg-card p-5">
          <p className="text-sm text-muted-foreground">
            What {app.name} said last
          </p>
          <pre className="mt-2 overflow-x-auto font-mono text-xs/5 md:text-sm">
            {problem ? `{ "error": "${problem}" }` : `{ "ok": true }`}
          </pre>
        </div>

        <h3 className="mt-6 pb-2 font-medium tracking-[0.015em]">
          {triesTitle(tries)}
        </h3>
        <ul className="text-sm">
          {answered.map(({ at, code, ms, resent }) => (
            <li
              key={at}
              className="grid grid-cols-[3.625rem_1fr_auto] border-t py-3 lg:grid-cols-[8.5rem_1fr_auto] lg:py-2"
            >
              <span className="font-mono tabular-nums">{at}</span>
              <span
                className={
                  code === 200 ? "text-delivered-text" : "text-failed-text"
                }
              >
                Answered {code}
                {resent && ", resent by you"}
              </span>
              <span className="font-mono text-muted-foreground tabular-nums">
                {ms?.toLocaleString("en-US")} ms
              </span>
            </li>
          ))}
          {refused.length > 0 && (
            <li className="border-t">
              <details className="group">
                <Summary>
                  <span className="lg:grid lg:grid-cols-[8.5rem_1fr]">
                    <span className="block font-mono tabular-nums">
                      {refused[refused.length - 1].at} to {refused[0].at}
                    </span>
                    {refused.length} connections refused while the app was down
                  </span>
                </Summary>
                <ul className="pb-3 text-muted-foreground lg:pl-34">
                  {refused.map(({ at }, i) => (
                    <li key={i} className="py-1">
                      <span className="mr-4 font-mono tabular-nums">{at}</span>
                      Connection refused
                    </li>
                  ))}
                </ul>
              </details>
            </li>
          )}
        </ul>

        <div className="mt-6 flex items-center justify-between gap-4">
          <h3 className="font-medium tracking-[0.015em]">Event body</h3>
          <button
            type="button"
            onClick={copy}
            aria-live="polite"
            className={cn(
              "h-11 min-w-11 rounded-full text-right text-sm font-medium",
              focusRing
            )}
          >
            {copyLabel}
          </button>
        </div>
        <pre className="overflow-x-auto font-mono text-sm">{body}</pre>

        <details className="group mt-6 border-t">
          <Summary>
            <span className="text-base font-medium tracking-[0.015em]">
              Headers
            </span>
          </Summary>
          <dl className="flex flex-col gap-3 pb-3 font-mono text-sm">
            {Object.entries(headersOf(event)).map(([name, value]) => (
              <div key={name}>
                <dt className="text-muted-foreground">{name}</dt>
                <dd className="wrap-anywhere">{value}</dd>
              </div>
            ))}
          </dl>
        </details>
      </div>

      <div className="flex flex-col gap-2 border-t px-4 py-3 md:flex-row md:items-center md:justify-between lg:px-8">
        <p role="status" className="text-sm text-muted-foreground">
          {tries[0].resent ? (
            `Sent again at ${tries[0].at}. ${app.name} accepted it.`
          ) : (
            <span className="max-md:hidden">
              Earlier tries stay in the history.
            </span>
          )}
        </p>
        <Button
          className="h-12 gap-2 bg-clip-border px-6 text-base md:h-11"
          onClick={() =>
            status === "Delivered" ? setConfirming(true) : send()
          }
        >
          <RotateCw aria-hidden strokeWidth={1.5} />
          Resend to {app.name}
        </Button>
      </div>

      {confirming && (
        <SendAgain
          title="Send this one again?"
          onConfirm={send}
          onClose={() => setConfirming(false)}
        >
          {app.name} already accepted this event at {tries[0].at}. If it doesn’t
          check for repeats,{" "}
          {event.customer
            ? `${event.customer} could get a second order.`
            : "it could handle the same event twice."}
        </SendAgain>
      )}
    </section>
  )
}

function Summary({ children }: { children: React.ReactNode }) {
  return (
    <summary
      className={cn(
        "flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 py-2 [&::-webkit-details-marker]:hidden",
        focusRing
      )}
    >
      {children}
      <ChevronDown
        aria-hidden
        className="size-4 shrink-0 text-muted-foreground group-open:rotate-180"
        strokeWidth={1.5}
      />
    </summary>
  )
}
