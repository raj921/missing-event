"use client"

import { useEffect, useState } from "react"
import Link from "next/link"

import { PillTab } from "@/components/pill-tab"
import { Button } from "@/components/ui/button"
import { callApi } from "@/lib/call-api"
import type { App } from "@/lib/data/apps"
import type { SendResult } from "@/lib/data/events"
import { cn, focusRing, radioStyle } from "@/lib/utils"

const types = {
  Stripe: [
    "payment_intent.succeeded",
    "payment_intent.payment_failed",
    "charge.refunded",
  ],
  Shopify: ["orders/paid", "orders/create", "orders/updated"],
  GitHub: ["push", "release", "deployment_status"],
}
type Source = keyof typeof types
const sources = Object.keys(types) as Source[]

const answers = [
  { mode: "healthy", label: "Works" },
  { mode: "fail_500", label: "Fails with a 503" },
  { mode: "slow_timeout", label: "Slow, takes 8 seconds to answer" },
]

interface Sent {
  at: string
  name: string
  eventIds: string[]
  results: SendResult[]
}

// An event sent to no app at all has no results, and is finished too.
const isMoving = ({ results }: Sent) =>
  results.some(({ sending, retrying }) => sending + retrying > 0)

const sectionTitle = "text-xl/7 font-light md:text-2xl md:tracking-[-0.01em]"

export function Simulator({ demoApps }: { demoApps: App[] }) {
  const [source, setSource] = useState<Source>("Stripe")
  const [type, setType] = useState(types.Stripe[0])
  const [modes, setModes] = useState(() =>
    Object.fromEntries(demoApps.map(({ id, mode }) => [id, mode]))
  )
  const [sent, setSent] = useState<Sent[]>([])
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string>()

  // Follows the newest few until every app has answered or we gave up.
  useEffect(() => {
    const moving = sent.slice(0, 5).filter(isMoving)
    if (moving.length === 0) return
    const timer = setTimeout(async () => {
      const updates = new Map(
        await Promise.all(
          moving.map(async (entry) => {
            const { data } = await loadResults(entry.eventIds)
            return [entry.eventIds, data ?? entry.results] as const
          })
        )
      )
      setSent((current) =>
        current.map((entry) => ({
          ...entry,
          results: updates.get(entry.eventIds) ?? entry.results,
        }))
      )
    }, 1_000)
    return () => clearTimeout(timer)
  }, [sent])

  async function changeMode(id: number, mode: string) {
    const before = modes[id]
    setModes((current) => ({ ...current, [id]: mode }))
    const result = await callApi("PATCH", `/apps/${id}`, { mock_mode: mode })
    setError(result.error)
    if (result.error) setModes((current) => ({ ...current, [id]: before }))
  }

  async function send(count: 1 | 100) {
    setSending(true)
    const { data, error } = await callApi<{ eventIds: string[] }>(
      "POST",
      "/simulate",
      { source: source.toLowerCase(), type, count }
    )
    const results = data && (await loadResults(data.eventIds)).data
    setSending(false)
    setError(error)
    if (!data) return
    setSent((current) => [
      {
        at: new Date().toTimeString().slice(0, 8),
        name: `${count > 1 ? `${count} × ` : ""}${source} ${type}`,
        eventIds: data.eventIds,
        results: results ?? [],
      },
      ...current,
    ])
  }

  return (
    <div className="flex flex-col gap-6 md:gap-10">
      <h1 className="text-headline-phone font-light md:text-headline">
        Send test events
      </h1>

      <div className="grid gap-x-16 gap-y-8 md:grid-cols-2 md:grid-rows-[auto_1fr]">
        <section aria-labelledby="which-event">
          <h2 id="which-event" className={sectionTitle}>
            Which event
          </h2>
          <div
            role="group"
            aria-label="Sent by"
            className="mt-3 mb-3 flex flex-wrap md:mb-4"
          >
            {sources.map((name) => (
              <PillTab
                key={name}
                pressed={name === source}
                onClick={() => {
                  setSource(name)
                  setType(types[name][0])
                }}
              >
                {name}
              </PillTab>
            ))}
          </div>
          {types[source].map((name) => (
            <label
              key={name}
              className="flex h-12 items-center gap-3 border-t font-mono text-sm"
            >
              <input
                type="radio"
                name="type"
                checked={name === type}
                onChange={() => setType(name)}
                className={radioStyle}
              />
              {name}
            </label>
          ))}
        </section>

        <section
          aria-labelledby="demo-apps"
          className="md:col-start-2 md:row-span-2 md:row-start-1"
        >
          <h2 id="demo-apps" className={sectionTitle}>
            How the demo apps answer
          </h2>
          <div className="mt-3 md:mt-4">
            {demoApps.map(({ id, name }) => (
              <fieldset key={id} className="border-t pt-4 pb-2">
                <legend className="float-left w-full font-medium tracking-[0.015em] wrap-anywhere">
                  {name}
                </legend>
                {answers.map(({ mode, label }) => (
                  <label
                    key={mode}
                    className="clear-left flex h-11 items-center gap-3 text-sm md:h-10"
                  >
                    <input
                      type="radio"
                      name={`app-${id}`}
                      checked={modes[id] === mode}
                      onChange={() => changeMode(id, mode)}
                      className={radioStyle}
                    />
                    {label}
                  </label>
                ))}
              </fieldset>
            ))}
          </div>
        </section>

        <div className="flex flex-col gap-2 md:flex-row md:flex-wrap">
          <Button
            onClick={() => send(1)}
            disabled={sending}
            className="h-12 bg-clip-border px-7 text-base"
          >
            Send 1 event
          </Button>
          <Button
            variant="ghost"
            onClick={() => send(100)}
            disabled={sending}
            className="h-12 border-input px-7 text-base"
          >
            Send 100 at once
          </Button>
          {error && (
            <p role="alert" className="w-full text-sm text-failed-text">
              {error}
            </p>
          )}
        </div>
      </div>

      <section aria-labelledby="just-sent">
        <h2 id="just-sent" className={sectionTitle}>
          Just sent
        </h2>
        <ul aria-live="polite" className="mt-3 text-sm md:mt-4">
          {sent.length === 0 && (
            <li className="border-t py-4 text-muted-foreground">
              Nothing yet. Each event you send shows how every app answered.
            </li>
          )}
          {sent.map(({ at, name, eventIds, results }) => (
            <li
              key={eventIds[0]}
              className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 border-t py-4 lg:grid-cols-[6.5rem_22.5rem_1fr]"
            >
              <p className="font-mono wrap-anywhere">
                <Link
                  href={
                    eventIds.length === 1
                      ? `/events?event=${eventIds[0]}`
                      : "/events"
                  }
                  prefetch={false}
                  className={cn(
                    "underline decoration-input underline-offset-4 hover:decoration-foreground",
                    focusRing
                  )}
                >
                  {name}
                </Link>
              </p>
              <p className="font-mono text-muted-foreground tabular-nums lg:order-first">
                {at}
              </p>
              <div className="col-span-2 flex flex-col gap-1 lg:col-span-1">
                {results.map((result) => (
                  <p
                    key={result.id}
                    className={cn(
                      "tabular-nums",
                      result.gave_up + result.retrying > 0
                        ? "text-failed-text"
                        : result.sending > 0
                          ? "text-muted-foreground"
                          : "text-delivered-text"
                    )}
                  >
                    {result.name}: {describe(result)}
                  </p>
                ))}
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}

const loadResults = (eventIds: string[]) =>
  callApi<SendResult[]>("GET", `/events/results?ids=${eventIds.join(",")}`)

/** "delivered" for one event, "60 delivered, 40 trying again (HTTP 503)" for many. */
function describe(result: SendResult) {
  const { delivered, sending, retrying, gave_up, last_error } = result
  const total = delivered + sending + retrying + gave_up
  const parts = [
    [delivered, "delivered"],
    [sending, "sending"],
    [retrying, "trying again"],
    [gave_up, "gave up"],
  ] as const
  const text = parts
    .filter(([count]) => count > 0)
    .map(([count, label]) => (total === 1 ? label : `${count} ${label}`))
    .join(", ")
  const failing = retrying + gave_up > 0 && last_error
  return failing ? `${text} (${last_error})` : text
}
