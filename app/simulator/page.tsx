"use client"

import { useState } from "react"

import { PillTab } from "@/components/pill-tab"
import { Button } from "@/components/ui/button"
import { cn, radioStyle } from "@/lib/utils"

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

const answers = {
  works: { label: "Works", result: "delivered" },
  fails: { label: "Fails with a 503", result: "503, next try in 5 s" },
  slow: {
    label: "Slow, times out after 5 seconds",
    result: "timed out, next try in 5 s",
  },
}
type Answer = keyof typeof answers

const demoApps = [
  { key: "orders", name: "Orders App", short: "Orders App" },
  {
    key: "analytics",
    name: "Analytics & Notifications App",
    short: "Analytics App",
  },
] as const

type Sent = {
  id: number
  at: string
  name: string
  orders: Answer
  analytics: Answer
}

const sectionTitle = "text-xl/7 font-light md:text-2xl md:tracking-[-0.01em]"

export default function Simulator() {
  const [source, setSource] = useState<Source>("Stripe")
  const [type, setType] = useState(types.Stripe[0])
  const [answer, setAnswer] = useState<Record<"orders" | "analytics", Answer>>({
    orders: "works",
    analytics: "works",
  })
  const [sent, setSent] = useState<Sent[]>([])

  // shortcut: nothing leaves the browser yet, send through the real webhook address in plan 06.
  function send(count: number) {
    setSent([
      {
        id: sent.length,
        at: new Date().toTimeString().slice(0, 8),
        name: `${count > 1 ? `${count} × ` : ""}${source} ${type}`,
        ...answer,
      },
      ...sent,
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
            {demoApps.map(({ key, name }) => (
              <fieldset key={key} className="border-t pt-4 pb-2">
                <legend className="float-left w-full font-medium tracking-[0.015em]">
                  {name}
                </legend>
                {(Object.keys(answers) as Answer[]).map((value) => (
                  <label
                    key={value}
                    className="clear-left flex h-11 items-center gap-3 text-sm md:h-10"
                  >
                    <input
                      type="radio"
                      name={key}
                      checked={answer[key] === value}
                      onChange={() => setAnswer({ ...answer, [key]: value })}
                      className={radioStyle}
                    />
                    {answers[value].label}
                  </label>
                ))}
              </fieldset>
            ))}
          </div>
        </section>

        <div className="flex flex-col gap-2 md:flex-row md:flex-wrap">
          <Button
            onClick={() => send(1)}
            className="h-12 bg-clip-border px-7 text-base"
          >
            Send 1 event
          </Button>
          <Button
            variant="ghost"
            onClick={() => send(100)}
            className="h-12 border-input px-7 text-base"
          >
            Send 100 at once
          </Button>
        </div>
      </div>

      <section aria-labelledby="just-sent">
        <h2 id="just-sent" className={sectionTitle}>
          Just sent
        </h2>
        <ul aria-live="polite" className="mt-3 text-sm md:mt-4">
          {sent.length === 0 && (
            <li className="border-t py-4 text-muted-foreground">
              Nothing yet. Each event you send shows how both apps answered.
            </li>
          )}
          {sent.map((event) => (
            <li
              key={event.id}
              className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 border-t py-4 lg:grid-cols-[6.5rem_22.5rem_17.5rem_1fr]"
            >
              <p className="font-mono wrap-anywhere">{event.name}</p>
              <p className="font-mono text-muted-foreground tabular-nums lg:order-first">
                {event.at}
              </p>
              {demoApps.map(({ key, short }) => (
                <p
                  key={key}
                  className={cn(
                    "col-span-2 lg:col-span-1",
                    event[key] === "works"
                      ? "text-delivered-text"
                      : "text-failed-text"
                  )}
                >
                  {short}: {answers[event[key]].result}
                </p>
              ))}
            </li>
          ))}
        </ul>
      </section>
    </div>
  )
}
