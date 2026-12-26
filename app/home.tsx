"use client"

import { useRef, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { RotateCw } from "lucide-react"

import { AppStatus } from "@/components/app-status"
import { OutageTimeline } from "@/components/outage-timeline"
import { Button, buttonVariants } from "@/components/ui/button"
import { resend } from "@/lib/call-api"
import type { App } from "@/lib/data/apps"
import type { Overview } from "@/lib/data/events"
import type { OutageReport } from "@/lib/outages/compute-reports"
import { useClock } from "@/lib/use-clock"
import { cn, focusRing } from "@/lib/utils"
import { answerText, duration, plural } from "@/lib/words"

const sectionTitle = "text-xl/7 font-light md:text-2xl md:tracking-[-0.01em]"

/** The headline and the sentence beside it: what happened, then what to do. */
function summary(
  { events, lastDay, gaveUp, waiting }: Overview,
  apps: App[],
  report?: OutageReport
) {
  const needsYou = `${plural(gaveUp, "event")} ${gaveUp === 1 ? "needs" : "need"} you.`
  if (events === 0) return ["No events yet.", "Send one to see it arrive.", ""]
  if (report && !report.endedAt)
    return [
      `${report.appName} is down.`,
      gaveUp ? needsYou : "We keep trying.",
      `${plural(report.events, "event")} caught so far. Every one is saved.`,
    ]
  if (report) {
    const others = report.events - report.needsAttention - report.retrying
    const down = Date.parse(report.endedAt!) - Date.parse(report.startedAt)
    return [
      `${report.appName} was down ${duration(down)}.`,
      needsYou,
      others
        ? `The other ${others} ${others === 1 ? "was" : "were"} delivered. Nothing was lost.`
        : "Every one is saved. Nothing was lost.",
    ]
  }
  if (gaveUp)
    return [
      needsYou,
      "Nothing was lost.",
      "Each one is saved, ready to resend.",
    ]
  const lately = `${plural(lastDay, "event")} in the last 24 hours, to ${plural(apps.length, "app")}.`
  if (waiting)
    return [
      `${plural(waiting, "event")} on the way.`,
      "Nothing needs you.",
      lately,
    ]
  return ["Everything was delivered.", "Nothing needs you.", lately]
}

export function Home({
  overview,
  apps,
  report,
  lastReport,
}: {
  overview: Overview
  apps: App[]
  report?: OutageReport
  lastReport?: OutageReport
}) {
  const router = useRouter()
  const clock = useClock(overview.now)
  const headingRef = useRef<HTMLHeadingElement>(null)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string>()
  const { gaveUp, gaveUpApps, needsYou } = overview
  const [first, second, detail] = summary(overview, apps, report)

  async function resendAll() {
    setSending(true)
    const results = await Promise.all(
      gaveUpApps.map(({ id }) => resend({ appId: id, status: "dead" }))
    )
    setSending(false)
    setError(results.find((result) => result.error)?.error)
    router.refresh()
    // The button goes away, so move to the headline that says what happened.
    headingRef.current?.focus()
  }

  return (
    <div className="flex flex-col gap-8 md:gap-12">
      <section className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between md:gap-8">
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="text-headline-phone font-light wrap-anywhere outline-none md:text-headline"
        >
          {first}
          <span className="block">{second}</span>
        </h1>
        {overview.events === 0 ? (
          <Link
            href="/simulator"
            className={cn(
              buttonVariants(),
              "h-12 bg-clip-border px-7 text-base"
            )}
          >
            Send a test event
          </Link>
        ) : (
          <p className="tracking-[0.015em] text-muted-foreground md:w-60 md:shrink-0">
            {detail}
          </p>
        )}
      </section>

      {gaveUp > 0 && (
        <section
          aria-labelledby="needs-you"
          className="rounded-panel bg-card px-5 pt-6 pb-2 md:px-8"
        >
          <div className="flex flex-col gap-4 pb-6 md:flex-row md:items-center md:justify-between">
            <div className="flex flex-col gap-1">
              <h2 id="needs-you" className={sectionTitle}>
                Needs you
              </h2>
              <p className="tracking-[0.015em] text-muted-foreground">
                We stopped trying. Fix{" "}
                {gaveUpApps.map(({ name }) => name).join(" and ")}, then resend.
              </p>
            </div>
            <Button
              onClick={resendAll}
              disabled={sending}
              className="h-12 gap-2 bg-clip-border px-7 text-base tracking-[0.015em]"
            >
              <RotateCw aria-hidden strokeWidth={1.5} />
              Resend {plural(gaveUp, "event")}
            </Button>
          </div>
          {error && (
            <p role="alert" className="pb-6 text-sm text-failed-text">
              {error}
            </p>
          )}

          <ul>
            {needsYou.map((event) => (
              <li
                key={event.id}
                className="relative grid grid-cols-[1fr_auto] gap-x-2 gap-y-1 border-t py-4 text-sm lg:grid-cols-[18rem_19rem_1fr_auto] lg:items-center lg:gap-x-4"
              >
                <div className="min-w-0">
                  <p className="font-medium wrap-anywhere lg:text-base lg:tracking-[0.015em]">
                    <Link
                      href={`/events?event=${event.event_id}`}
                      prefetch={false}
                      className="outline-none after:absolute after:inset-0 focus-visible:after:outline-2 focus-visible:after:outline-primary"
                    >
                      {event.customer_ref ?? "No customer"}
                    </Link>
                  </p>
                  <p className="text-muted-foreground">
                    {event.summary ?? event.app}, arrived{" "}
                    {clock.when(event.arrived)}
                  </p>
                </div>
                <p className="hidden font-mono wrap-anywhere lg:block">
                  {event.source} {event.type}
                </p>
                <p className="order-last col-span-2 font-mono wrap-anywhere lg:order-0 lg:col-span-1">
                  {answerText({
                    code: event.status_code,
                    errorType: event.error_type,
                    response: event.response_body,
                  })}
                </p>
                <p className="font-medium text-failed-text tabular-nums">
                  Gave up {clock.when(event.gave_up)}
                </p>
              </li>
            ))}
          </ul>
          {gaveUp > needsYou.length && (
            <Link
              href="/events?status=gave-up"
              className={cn(
                "flex h-13 items-center border-t text-sm font-medium",
                focusRing
              )}
            >
              See all {gaveUp.toLocaleString("en-US")}
            </Link>
          )}
        </section>
      )}

      {report && (
        <OutageTimeline report={report} now={overview.now} clock={clock} />
      )}

      <section aria-labelledby="your-apps" className="mt-4 flex flex-col gap-6">
        <h2 id="your-apps" className={sectionTitle}>
          Your apps now
        </h2>
        <ul>
          {apps.map((app) => (
            <li
              key={app.id}
              className="grid gap-y-1 border-t py-4 tracking-[0.015em] lg:grid-cols-[21rem_20rem_1fr] lg:gap-x-8 lg:py-5"
            >
              <p className="font-medium wrap-anywhere">{app.name}</p>
              <AppStatus app={app} when={clock.when} className="lg:text-base" />
            </li>
          ))}
        </ul>
      </section>

      {!report && lastReport?.endedAt && (
        <section
          aria-labelledby="last-outage"
          className="mt-4 flex flex-col gap-6"
        >
          <h2 id="last-outage" className={sectionTitle}>
            Last outage
          </h2>
          <LastOutage report={lastReport} clock={clock} />
        </section>
      )}
    </div>
  )
}

function LastOutage({
  report,
  clock,
}: {
  report: OutageReport
  clock: ReturnType<typeof useClock>
}) {
  const start = Date.parse(report.startedAt)
  const end = Date.parse(report.endedAt!)
  const format = end - start < 120_000 ? clock.seconds : clock.minutes
  return (
    <div className="grid gap-y-1 border-t py-4 tracking-[0.015em] lg:grid-cols-[21rem_20rem_1fr] lg:gap-x-8 lg:py-5">
      <p className="font-medium wrap-anywhere">
        {report.appName}, {clock.day(start)}
      </p>
      <p className="tabular-nums">
        Down {duration(end - start)}
        {clock.ready && `, ${format(start)} to ${format(end)}`}
      </p>
      <p className="text-sm text-muted-foreground lg:text-base">
        {report.retrying
          ? `${report.events - report.retrying} of ${plural(report.events, "event")} delivered so far`
          : `All ${plural(report.events, "event")} delivered`}
      </p>
    </div>
  )
}
