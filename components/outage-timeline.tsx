import { X } from "lucide-react"

// Minutes after 02:00, one per event.
// shortcut: sample data from the design, replace with a database query in plan 06.
const arrived = [
  11.32, 11.63, 11.68, 11.73, 12.02, 12.07, 12.15, 12.43, 12.52, 12.99, 13.14,
  13.25, 13.57, 14.07, 14.1, 14.29, 14.6, 14.98, 15.2, 16.23, 17.38, 17.6,
  17.69, 18.26, 19.95, 20.58, 21.05, 21.14, 22.55, 23.55, 23.62, 24.35, 24.39,
  24.57, 24.88, 27.4, 28.36, 28.53, 28.89, 29.08, 29.2, 29.38, 29.56,
]
const delivered = [
  30.02, 30.05, 30.14, 30.27, 30.35, 30.38, 30.47, 30.8, 30.81, 30.93, 31.57,
  31.62, 32.29, 32.34, 32.37, 32.47, 32.5, 32.91, 32.93, 33.0, 33.06, 33.13,
  33.13, 33.35, 33.44, 33.55, 33.55, 33.87, 34.21, 34.5, 34.68, 35.95, 37.65,
  37.75, 37.9, 37.94, 37.97, 38.03, 40.19, 40.68, 40.96,
]
const gaveUp = [72.5, 78.4]

const ticks = [
  { minute: 0, label: "02:00", className: "hidden md:block" },
  { minute: 10, label: "02:10", className: "-translate-x-1/2" },
  { minute: 30, label: "02:30", className: "-translate-x-1/2" },
  { minute: 50, label: "02:50", className: "-translate-x-1/2" },
  { minute: 70, label: "03:10", className: "-translate-x-1/2" },
  {
    minute: 90,
    label: "03:30",
    className: "hidden -translate-x-full md:block",
  },
]

// --start and --span are the visible minutes. Phones show a shorter range.
const at = (minute: number) => ({
  left: `calc((${minute} - var(--start)) / var(--span) * 100%)`,
})

export function OutageTimeline() {
  return (
    <section aria-labelledby="overnight" className="mt-4 flex flex-col gap-6">
      <h2
        id="overnight"
        className="text-xl/7 font-light md:text-2xl md:tracking-[-0.01em]"
      >
        Overnight, 25 December
      </h2>

      <div
        role="img"
        aria-label={`Orders App was down from 02:10 to 02:30. ${arrived.length} events arrived, ${delivered.length} were delivered by 02:41, and ${gaveUp.length} gave up at 03:12 and 03:18.`}
        className="relative h-42 text-sm whitespace-nowrap text-muted-foreground [--span:80] [--start:5] md:[--span:90] md:[--start:0]"
      >
        <div
          className="absolute top-6 h-29 bg-card md:top-0 md:h-35"
          style={{ ...at(10), width: "calc(20 / var(--span) * 100%)" }}
        />
        <p
          className="absolute top-0 font-medium text-foreground md:top-1.5 md:pl-3"
          style={at(10)}
        >
          Down 20 minutes
        </p>

        <p className="absolute top-10.5 hidden md:block">Arrived</p>
        {arrived.map((minute, i) => (
          <span
            key={i}
            className="absolute top-8 h-10 w-px bg-input md:w-0.5"
            style={at(minute)}
          />
        ))}
        <p className="absolute top-10.5 pl-2 md:hidden" style={at(30)}>
          {arrived.length} arrived
        </p>

        <p className="absolute top-23.5 hidden md:block">Delivered</p>
        {delivered.map((minute, i) => (
          <span
            key={i}
            className="absolute top-21 h-10 w-px bg-delivered md:w-0.5"
            style={at(minute)}
          />
        ))}
        <p className="absolute top-23.5 pl-2 md:pl-3" style={at(41.3)}>
          {delivered.length} delivered
          <span className="hidden md:inline"> by 02:41</span>
        </p>

        {gaveUp.map((minute) => (
          <X
            key={minute}
            className="absolute top-24 size-4 -translate-x-1/2 text-failed"
            style={at(minute)}
          />
        ))}
        <p
          className="absolute top-18 -translate-x-3/4 font-medium text-failed-text md:top-23.5 md:translate-x-0 md:pl-5"
          style={at(78.4)}
        >
          {gaveUp.length} gave up
        </p>

        <div className="absolute inset-x-0 top-35 border-t" />
        {ticks.map(({ minute, label, className }) => (
          <p
            key={label}
            className={`absolute top-38 font-mono text-xs tabular-nums ${className}`}
            style={at(minute)}
          >
            {label}
          </p>
        ))}
      </div>

      <p className="tracking-[0.015em]">
        38 connections refused, 5 timed out. 12 payments were caught in it.
      </p>
    </section>
  )
}
