import { X } from "lucide-react"

import type { OutageReport } from "@/lib/outages/compute-reports"
import type { useClock } from "@/lib/use-clock"
import { duration, plural } from "@/lib/words"

const SECOND = 1_000
const MINUTE = 60 * SECOND
const HOUR = 60 * MINUTE
const steps = [
  ...[1, 5, 10, 15, 30].map((n) => n * SECOND),
  ...[1, 2, 5, 10, 15, 30].map((n) => n * MINUTE),
  ...[1, 2, 3, 6, 12, 24, 48].map((n) => n * HOUR),
]

/** One bar per event an outage caught, on real times. */
export function OutageTimeline({
  report,
  now,
  clock,
}: {
  report: OutageReport
  now: number
  clock: ReturnType<typeof useClock>
}) {
  const { arrived, delivered, gaveUp } = report.timeline
  const start = Date.parse(report.startedAt)
  const end = report.endedAt ? Date.parse(report.endedAt) : now
  const last = Math.max(end, ...delivered, ...gaveUp)
  const padding = Math.max(last - start, SECOND) * 0.04
  const from = start - padding
  const span = last + padding - from

  const percent = (time: number) =>
    Math.min(100, Math.max(0, ((time - from) / span) * 100))
  const at = (time: number) => ({ left: `${percent(time)}%` })

  const step = steps.find((size) => span / size <= 4) ?? steps[steps.length - 1]
  const offset = new Date(from).getTimezoneOffset() * MINUTE
  const ticks: number[] = []
  let tick = Math.ceil((from - offset) / step) * step + offset
  // The last tenth stays free, so a label never runs off a phone.
  for (; tick < from + span * 0.9; tick += step) ticks.push(tick)

  const lanes = [
    { label: `${arrived.length} arrived`, times: arrived, bar: "bg-input" },
    {
      label: `${delivered.length} delivered`,
      times: delivered,
      bar: "bg-delivered",
    },
  ]
  const length = duration(end - start)

  return (
    <section aria-labelledby="timeline" className="mt-4 flex flex-col gap-6">
      <h2
        id="timeline"
        className="text-xl/7 font-light md:text-2xl md:tracking-[-0.01em]"
      >
        What happened, {clock.day(start)}
      </h2>

      <div
        role="img"
        aria-label={`${report.appName} ${
          report.endedAt
            ? `was down from ${clock.exact(start)} to ${clock.exact(end)}`
            : `has been down since ${clock.exact(start)}`
        }. ${plural(arrived.length, "event")} arrived, ${delivered.length} got through and ${gaveUp.length} gave up.`}
        className="grid grid-cols-[6rem_1fr] text-sm whitespace-nowrap text-muted-foreground md:grid-cols-[10rem_1fr]"
      >
        <div className="border-b pt-8">
          {lanes.map(({ label }) => (
            <p key={label} className="flex h-13 items-center tabular-nums">
              {label}
            </p>
          ))}
          {gaveUp.length > 0 && (
            <p className="flex h-10 items-center font-medium text-failed-text tabular-nums">
              {gaveUp.length} gave up
            </p>
          )}
        </div>

        <div className="relative border-b pt-8">
          <div
            className="absolute inset-y-0 bg-card"
            style={{ ...at(start), right: `${100 - percent(end)}%` }}
          />
          <p
            className="absolute top-1.5 pl-2 font-medium text-foreground"
            style={at(start)}
          >
            {report.endedAt ? `Down ${length}` : `Down for ${length} so far`}
          </p>
          {lanes.map(({ label, times, bar }) => (
            <div key={label} className="relative h-13">
              {times.map((time, i) => (
                <span
                  key={i}
                  className={`absolute top-1.5 h-10 w-px md:w-0.5 ${bar}`}
                  style={at(time)}
                />
              ))}
            </div>
          ))}
          {gaveUp.length > 0 && (
            <div className="relative h-10">
              {gaveUp.map((time, i) => (
                <X
                  key={i}
                  className="absolute top-3 size-4 -translate-x-1/2 text-failed"
                  style={at(time)}
                />
              ))}
            </div>
          )}
        </div>

        <div className="relative col-start-2 mt-3 h-4 font-mono text-xs tabular-nums">
          {clock.ready &&
            ticks.map((time) => (
              <p
                key={time}
                className="absolute -translate-x-1/2"
                style={at(time)}
              >
                {step < MINUTE ? clock.seconds(time) : clock.minutes(time)}
              </p>
            ))}
        </div>
      </div>

      <p className="tracking-[0.015em]">
        {report.reasons}. {whoWasCaught(report)}
      </p>
    </section>
  )
}

function whoWasCaught(report: OutageReport) {
  const { paymentsAndOrders, customers, eventsWithoutCustomer } = report
  const who = customers ? `, from ${plural(customers, "customer")}` : ""
  const unknown = eventsWithoutCustomer
    ? ` ${plural(eventsWithoutCustomer, "event")} didn’t name a customer.`
    : ""
  const verb = paymentsAndOrders === 1 ? "was" : "were"
  return `${paymentsAndOrders} of them ${verb} about payments or orders${who}.${unknown}`
}
