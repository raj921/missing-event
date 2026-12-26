import { useEffect, useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowLeft, ChevronDown, RotateCw, X } from "lucide-react"

import { SendAgain } from "@/app/events/send-again"
import { PillTab } from "@/components/pill-tab"
import { Button } from "@/components/ui/button"
import { resend } from "@/lib/call-api"
import type { App } from "@/lib/data/apps"
import type { EventDetails } from "@/lib/data/events"
import { useClock } from "@/lib/use-clock"
import { cn, focusRing } from "@/lib/utils"

import { duration, plural, tryText } from "@/lib/words"

/** The body with line breaks, or exactly as it came if it isn't JSON. */
function pretty(text: string) {
  try {
    return JSON.stringify(JSON.parse(text), null, 2)
  } catch {
    return text
  }
}

export function EventPanel({
  event,
  apps,
  now,
  closeHref,
}: {
  event: EventDetails
  apps: App[]
  now: number
  closeHref: string
}) {
  const router = useRouter()
  const clock = useClock(now)
  const sent = apps.flatMap((app) => {
    const delivery = event.deliveries.find(({ appId }) => appId === app.id)
    return delivery ? { app, delivery } : []
  })
  const [appId, setAppId] = useState(
    () =>
      (sent.find(({ delivery }) => delivery.status !== "Delivered") ?? sent[0])
        ?.app.id
  )
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string>()
  const [confirming, setConfirming] = useState(false)
  const [copyLabel, setCopyLabel] = useState("Copy")
  const headingRef = useRef<HTMLHeadingElement>(null)

  // Focus moves in on open and back to the event's row on close.
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true })
    return () =>
      document
        .getElementById(`event-${event.id}`)
        ?.focus({ preventScroll: true })
  }, [event.id])

  useEffect(() => {
    function closeOnEscape(key: KeyboardEvent) {
      if (key.key === "Escape" && !document.querySelector("dialog[open]"))
        router.replace(closeHref, { scroll: false })
    }
    window.addEventListener("keydown", closeOnEscape)
    return () => window.removeEventListener("keydown", closeOnEscape)
  }, [router, closeHref])

  const body = event.bodyCut ? event.body : pretty(event.body)
  const shown = sent.find(({ app }) => app.id === appId)
  const tries = shown?.delivery.history ?? []
  const [latest] = tries

  async function send() {
    if (!shown) return
    setSending(true)
    const result = await resend({
      deliveryId: shown.delivery.id,
      includeDelivered: true,
    })
    setSending(false)
    setError(result.error)
    router.refresh()
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(event.body)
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
          href={closeHref}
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
              {clock.when(event.at)}
            </p>
          </div>
          <Link
            href={closeHref}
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
          {sent.map(({ app, delivery }) => (
            <PillTab
              key={app.id}
              pressed={app.id === appId}
              onClick={() => {
                setAppId(app.id)
                setError(undefined)
              }}
            >
              <span className="max-w-44 truncate">{app.name}</span>
              <span
                className={cn(
                  "font-normal",
                  delivery.status === "Gave up" && "text-failed-text",
                  delivery.status === "Delivered" && "text-delivered-text"
                )}
              >
                {delivery.status}
              </span>
            </PillTab>
          ))}
        </div>

        {shown ? (
          <>
            <div className="mt-6 rounded-panel bg-card p-5">
              <p className="text-sm wrap-anywhere text-muted-foreground">
                What {shown.app.name} said last
              </p>
              <pre className="mt-2 max-h-60 overflow-auto font-mono text-xs/5 md:text-sm">
                {latest
                  ? latest.response || latest.errorMessage || tryText(latest)
                  : "Nothing yet. The first try is on its way."}
              </pre>
            </div>

            <h3 className="mt-6 pb-2 font-medium tracking-[0.015em]">
              {plural(tries.length, "try").replace("trys", "tries")}
              {tries.length > 1 &&
                ` in ${duration(latest.at - tries[tries.length - 1].at)}`}
            </h3>
            <ul className="text-sm">
              {tries.map((attempt) => (
                <li
                  key={attempt.id}
                  className="grid grid-cols-[8.5rem_1fr_auto] gap-x-2 border-t py-3 lg:py-2"
                >
                  <span className="font-mono tabular-nums">
                    {clock.exact(attempt.at)}
                  </span>
                  <span
                    className={
                      attempt.errorType
                        ? "text-failed-text"
                        : "text-delivered-text"
                    }
                  >
                    {tryText(attempt)}
                    {attempt.resent && ", resent"}
                  </span>
                  <span className="font-mono text-muted-foreground tabular-nums">
                    {attempt.ms.toLocaleString("en-US")} ms
                  </span>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="text-muted-foreground">
            This event wasn’t sent anywhere. There were no apps when it arrived.
          </p>
        )}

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
        {event.bodyCut && (
          <p className="mt-2 text-sm text-muted-foreground">
            This is the start of a very long body. All of it is saved and sent.
          </p>
        )}

        <details className="group mt-6 border-t">
          <Summary>
            <span className="text-base font-medium tracking-[0.015em]">
              Headers
            </span>
          </Summary>
          <dl className="flex flex-col gap-3 pb-3 font-mono text-sm">
            {event.headers.map(([name, value]) => (
              <div key={name}>
                <dt className="text-muted-foreground">{name}</dt>
                <dd className="wrap-anywhere">{value}</dd>
              </div>
            ))}
          </dl>
        </details>
      </div>

      {shown && (
        <div className="flex flex-col gap-2 border-t px-4 py-3 md:flex-row md:items-center md:justify-between lg:px-8">
          <p role="status" className="text-sm text-muted-foreground">
            {error ? (
              <span className="text-failed-text">{error}</span>
            ) : latest?.resent && !latest.errorType ? (
              `Sent again at ${clock.exact(latest.at)}. ${shown.app.name} accepted it.`
            ) : (
              <span className="max-md:hidden">
                Earlier tries stay in the history.
              </span>
            )}
          </p>
          <Button
            className="h-12 min-w-0 gap-2 bg-clip-border px-6 text-base md:h-11"
            // One that is still being sent goes out on its own.
            disabled={
              sending ||
              shown.delivery.status === "Sending" ||
              shown.delivery.status === "Retrying"
            }
            onClick={() =>
              shown.delivery.status === "Delivered"
                ? setConfirming(true)
                : send()
            }
          >
            <RotateCw aria-hidden strokeWidth={1.5} />
            <span className="truncate md:max-w-60">
              Resend to {shown.app.name}
            </span>
          </Button>
        </div>
      )}

      {confirming && shown && (
        <SendAgain
          title="Send this one again?"
          onConfirm={send}
          onClose={() => setConfirming(false)}
        >
          {shown.app.name} already accepted this event
          {latest && ` at ${clock.when(latest.at)}`}. If it doesn’t check for
          repeats,{" "}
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
