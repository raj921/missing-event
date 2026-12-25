"use client"

import { useState } from "react"
import { Plus } from "lucide-react"

import { AppForm, type AppSettings } from "@/app/apps/app-form"
import { Button } from "@/components/ui/button"

type App = AppSettings & { id: number; status?: string; lastAnswer?: string }

// shortcut: sample data from the design, changes are lost on reload, replace with the database in plan 06.
const sampleApps: App[] = [
  {
    id: 1,
    name: "Orders App",
    status: "Working since 02:30",
    lastAnswer: "Last answer in 212 ms",
    address: "https://orders.example.com/webhooks",
    seconds: 5,
    atOnce: 5,
    retry: "standard",
  },
  {
    id: 2,
    name: "Analytics & Notifications App",
    status: "Working, not affected",
    lastAnswer: "Last answer in 88 ms",
    address: "https://analytics.example.com/webhooks",
    seconds: 5,
    atOnce: 5,
    retry: "demo",
  },
]

const plural = (count: number, word: string) =>
  `Up to ${count} ${word}${count === 1 ? "" : "s"}`

export default function Apps() {
  const [apps, setApps] = useState(sampleApps)
  const [open, setOpen] = useState<number | "new">()
  // Focus goes back to the button that opened the form.
  const [lastOpen, setLastOpen] = useState<number | "new">()

  function openForm(target: number | "new") {
    setOpen(target)
    setLastOpen(target)
  }

  function save(settings: AppSettings) {
    setApps(
      open === "new"
        ? [...apps, { id: apps.length + 1, ...settings }]
        : apps.map((app) => (app.id === open ? { ...app, ...settings } : app))
    )
    setOpen(undefined)
  }

  if (open)
    return (
      <AppForm
        app={apps.find(({ id }) => id === open)}
        onSave={save}
        onCancel={() => setOpen(undefined)}
      />
    )

  return (
    <div className="grid gap-6 md:grid-cols-[1fr_auto] md:items-center md:gap-y-10">
      <div className="flex flex-col gap-2">
        <h1 className="text-headline-phone font-light md:text-headline">
          Apps
        </h1>
        <p className="tracking-[0.015em] text-muted-foreground">
          Each app gets its own copy of every event. A slow one never holds up
          the other.
        </p>
      </div>

      <ul className="flex flex-col gap-6 md:col-span-2 md:row-start-2">
        {apps.map((app) => {
          // Long addresses break after the domain on phones.
          const [, domain, path] =
            app.address.match(/^(\w+:\/\/[^/]*)(.*)$/) ?? []
          return (
            <li
              key={app.id}
              className="grid grid-cols-[1fr_auto] items-start gap-x-4 gap-y-4 rounded-panel bg-card p-5 lg:grid-cols-[19rem_1fr_auto] lg:gap-x-8 lg:p-8"
            >
              <div className="flex min-w-0 flex-col gap-1">
                <h2 className="text-xl/7 font-light wrap-anywhere md:text-2xl md:tracking-[-0.01em]">
                  {app.name}
                </h2>
                {app.status ? (
                  <p className="tracking-[0.015em] text-delivered-text">
                    {app.status}
                  </p>
                ) : (
                  <p className="tracking-[0.015em] text-muted-foreground">
                    No events yet
                  </p>
                )}
                {app.lastAnswer && (
                  <p className="text-sm text-muted-foreground tabular-nums">
                    {app.lastAnswer}
                  </p>
                )}
              </div>

              <Button
                variant="ghost"
                aria-label={`Edit ${app.name}`}
                autoFocus={lastOpen === app.id}
                onClick={() => openForm(app.id)}
                className="-mt-2 -mr-4 h-11 px-4 hover:bg-background lg:order-last"
              >
                Edit
              </Button>

              <dl className="col-span-2 text-sm lg:col-span-1 lg:mr-8">
                <Setting label="Address">
                  <span className="font-mono">
                    {domain}
                    <wbr />
                    {path}
                  </span>
                </Setting>
                <Setting label="Waits for an answer">
                  {plural(app.seconds, "second")}
                </Setting>
                <Setting label="Sends at once">
                  {plural(app.atOnce, "event")}
                </Setting>
                <Setting label="If it fails">
                  {app.retry === "demo"
                    ? "Demo: retries for about 1 minute"
                    : "Retries for about 1 hour"}
                </Setting>
              </dl>
            </li>
          )
        })}
      </ul>

      <Button
        autoFocus={lastOpen === "new"}
        onClick={() => openForm("new")}
        className="h-12 gap-2 bg-clip-border px-7 text-base md:col-start-2 md:row-start-1"
      >
        <Plus aria-hidden strokeWidth={1.5} />
        Add app
      </Button>
    </div>
  )
}

function Setting({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <div className="grid gap-0.5 border-t py-3 lg:grid-cols-[11.5rem_1fr] lg:gap-4 lg:py-3.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 wrap-anywhere">{children}</dd>
    </div>
  )
}
