import { useSyncExternalStore } from "react"

export const statuses = ["Gave up", "Retrying", "Delivered"] as const
export type Status = (typeof statuses)[number]

export const apps = [
  { key: "orders", name: "Orders App", width: "@4xl:w-48" },
  { key: "analytics", name: "Analytics App", width: "@4xl:w-40" },
] as const
export type AppKey = (typeof apps)[number]["key"]

// Newest first. No code means the connection was refused.
type Try = { at: string; code?: number; ms?: number; resent?: boolean }
export type Delivery = {
  status: Status
  text: string
  problem?: string
  tries: Try[]
}
export type SampleEvent = {
  id: string
  arrived: string
  customer?: string
  source: string
  type: string
  summary?: string
  data: object
} & Record<AppKey, Delivery>

export type Target = { id: string; app: AppKey }

const delivered = (at: string, ms: number): Delivery => ({
  status: "Delivered",
  text: "Delivered",
  tries: [{ at, code: 200, ms }],
})

const refused = (...times: string[]): Try[] => times.map((at) => ({ at }))

// Failed events come first, then newest.
// shortcut: sample data from the design, changes are lost on reload, replace with the database in plan 06.
const sampleEvents: SampleEvent[] = [
  {
    id: "evt_15d28028",
    arrived: "02:14",
    customer: "maya.lindqvist@example.com",
    source: "Stripe",
    type: "payment_intent.succeeded",
    summary: "$84.00 payment",
    data: { object: { amount: 8400, currency: "usd" } },
    orders: {
      status: "Gave up",
      text: "Gave up 03:12",
      problem: "SKU TEE-BLK-M not found",
      tries: [
        { at: "03:12", code: 500, ms: 241 },
        { at: "03:02", code: 500, ms: 198 },
        { at: "02:52", code: 500, ms: 224 },
        { at: "02:42", code: 500, ms: 207 },
        { at: "02:33", code: 500, ms: 1204 },
        ...refused(
          "02:23",
          "02:20",
          "02:18",
          "02:16",
          "02:15",
          "02:14",
          "02:14"
        ),
      ],
    },
    analytics: delivered("02:14", 91),
  },
  {
    id: "evt_15d28029",
    arrived: "02:21",
    customer: "t.okafor@example.com",
    source: "Shopify",
    type: "orders/paid",
    summary: "$129.50 order",
    data: { total_price: "129.50", currency: "USD" },
    orders: {
      status: "Gave up",
      text: "Gave up 03:18",
      problem: "SKU TEE-BLK-L not found",
      tries: [
        { at: "03:18", code: 500, ms: 219 },
        { at: "03:08", code: 500, ms: 203 },
        { at: "02:58", code: 500, ms: 231 },
        { at: "02:48", code: 500, ms: 196 },
        { at: "02:39", code: 500, ms: 612 },
        ...refused(
          "02:29",
          "02:27",
          "02:25",
          "02:23",
          "02:22",
          "02:21",
          "02:21"
        ),
      ],
    },
    analytics: delivered("02:21", 84),
  },
  {
    id: "evt_1008",
    arrived: "08:41",
    customer: "sara.jensen@example.com",
    source: "Shopify",
    type: "orders/paid",
    data: { total_price: "42.00", currency: "USD" },
    orders: delivered("08:41", 212),
    analytics: delivered("08:41", 88),
  },
  {
    id: "evt_1007",
    arrived: "08:36",
    source: "GitHub",
    type: "push",
    data: { ref: "refs/heads/main", commits: 3 },
    orders: delivered("08:36", 187),
    analytics: delivered("08:36", 79),
  },
  {
    id: "evt_1006",
    arrived: "08:22",
    customer: "m.rossi@example.com",
    source: "Stripe",
    type: "charge.refunded",
    data: { object: { amount_refunded: 3150, currency: "usd" } },
    orders: delivered("08:22", 204),
    analytics: delivered("08:22", 93),
  },
  {
    id: "evt_1005",
    arrived: "08:07",
    source: "GitHub",
    type: "deployment_status",
    data: { state: "success", environment: "production" },
    orders: delivered("08:07", 176),
    analytics: delivered("08:07", 81),
  },
  {
    id: "evt_1004",
    arrived: "07:58",
    customer: "alexandria.montgomery-whitfield@example.com",
    source: "Shopify",
    type: "orders/updated",
    data: { total_price: "310.25", currency: "USD" },
    orders: delivered("07:58", 233),
    analytics: delivered("07:58", 90),
  },
  {
    id: "evt_1003",
    arrived: "02:28",
    customer: "j.chen@example.com",
    source: "Stripe",
    type: "payment_intent.succeeded",
    data: { object: { amount: 5900, currency: "usd" } },
    orders: {
      status: "Delivered",
      text: "Delivered on 5th try",
      tries: [
        { at: "02:30", code: 200, ms: 318 },
        ...refused("02:29", "02:29", "02:28", "02:28"),
      ],
    },
    analytics: delivered("02:28", 86),
  },
]

/** A resend adds a try on top. It never touches earlier tries or other apps. */
export function withResent(
  events: SampleEvent[],
  targets: Target[],
  at: string
): SampleEvent[] {
  return events.map((event) =>
    targets
      .filter(({ id }) => id === event.id)
      .reduce<SampleEvent>(
        (next, { app }) => ({
          ...next,
          [app]: {
            status: "Delivered",
            text: "Delivered after resend",
            tries: [
              { at, code: 200, ms: 212, resent: true },
              ...next[app].tries,
            ],
          },
        }),
        event
      )
  )
}

let current = sampleEvents
const listeners = new Set<() => void>()

export function resend(targets: Target[]) {
  current = withResent(current, targets, new Date().toTimeString().slice(0, 5))
  listeners.forEach((listener) => listener())
}

export const useEvents = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => current,
    () => sampleEvents
  )
