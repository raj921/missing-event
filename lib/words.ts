/** Everything the screens say about stored data, in the words of docs/DESIGN.md. */

// Worst first. The position is the `rank` the event queries use.
export const statuses = ["Gave up", "Retrying", "Sending", "Delivered"] as const
export type Status = (typeof statuses)[number]
/** The same statuses as they appear in the address. */
export const statusSlugs = statuses.map((status) =>
  status.toLowerCase().replace(" ", "-")
)

export interface DeliverySummary {
  id: string
  appId: number
  status: Status
  /** Tries since it was last sent or resent. */
  tries: number
  resent: boolean
  /** When its status last changed. */
  at: number
  nextAt: number
}

export interface Try {
  id: string
  at: number
  ms: number
  code: number | null
  errorType: string | null
  errorMessage: string | null
  response: string | null
  resent: boolean
}

export const plural = (count: number, word: string) =>
  `${count.toLocaleString("en-US")} ${word}${count === 1 ? "" : "s"}`

/** "45 seconds", "20 minutes" or "3 hours". */
export function duration(ms: number) {
  const seconds = Math.max(1, Math.round(ms / 1000))
  // Up to 2 minutes, so 91 seconds never reads as "2 minutes".
  if (seconds < 120) return plural(seconds, "second")
  const minutes = Math.round(seconds / 60)
  if (minutes < 120) return plural(minutes, "minute")
  return plural(Math.round(minutes / 60), "hour")
}

const ordinal = (count: number) =>
  `${count}${count === 2 ? "nd" : count === 3 ? "rd" : "th"}`

export function deliveryText(
  delivery: DeliverySummary,
  now: number,
  when: (at: number) => string
) {
  switch (delivery.status) {
    case "Gave up":
      return `Gave up ${when(delivery.at)}`
    case "Retrying":
      return delivery.nextAt > now
        ? `Retrying, next ${when(delivery.nextAt)}`
        : "Retrying now"
    case "Sending":
      return "Sending"
    case "Delivered":
      if (delivery.resent) return "Delivered after resend"
      return delivery.tries > 1
        ? `Delivered on ${ordinal(delivery.tries)} try`
        : "Delivered"
  }
}

const errorText: Record<string, string> = {
  timeout: "No answer in time",
  connection_refused: "Connection refused",
  network_error: "Network error",
  blocked_address: "Blocked, the address is private",
  worker_crash: "Interrupted on our side",
}

export function tryText({ code, errorType }: Pick<Try, "code" | "errorType">) {
  if (code) return `Answered ${code}`
  return errorText[errorType ?? ""] ?? "No answer"
}

/** The useful part of what an app answered: its own error message if it sent one. */
export function answerText(
  answer: Pick<Try, "code" | "errorType" | "response">
) {
  if (!answer.code) return tryText(answer)
  let message = answer.response?.trim()
  try {
    const parsed = JSON.parse(message ?? "")
    const found = parsed?.error?.message ?? parsed?.error ?? parsed?.message
    if (typeof found === "string") message = found
  } catch {
    // Not JSON, so show the text as it came.
  }
  return message ? `${answer.code}: ${message.slice(0, 160)}` : tryText(answer)
}

function money(amount: number, currency: string, inSmallestUnit: boolean) {
  const format = new Intl.NumberFormat("en-US", { style: "currency", currency })
  const digits = format.resolvedOptions().maximumFractionDigits ?? 2
  return format.format(inSmallestUnit ? amount / 10 ** digits : amount)
}

/** "$84.00 payment", when the event says how much it was about. */
export function summarize(source: string, type: string, body: string | null) {
  try {
    const event = JSON.parse(body ?? "")
    if (source === "Stripe") {
      const { amount, amount_refunded, currency } = event.data.object
      const refund = type.includes("refund")
      const cents = refund ? amount_refunded : amount
      // Disputes and payouts have an amount too, but nobody paid it to Riya.
      const [, result] =
        type.match(/^(?:charge|payment_intent)\..*(succeeded|failed)$/) ?? []
      if (typeof cents !== "number" || !(refund || result)) return
      const what = refund
        ? "refund"
        : result === "failed"
          ? "failed payment"
          : "payment"
      return `${money(cents, currency, true)} ${what}`
    }
    if (source === "Shopify" && event.total_price)
      return `${money(Number(event.total_price), event.currency, false)} order`
  } catch {
    // Any sender can leave these fields out, and the type still says what it was.
  }
}

/** How an app is doing, for Home and Apps. */
export function appStatus(
  app: {
    lastTry: { ok: boolean } | null
    outage: { startedAt: string; endedAt: string | null } | null
  },
  when: (at: number) => string
) {
  if (!app.lastTry) return { text: "No events yet", tone: "quiet" } as const
  if (app.outage && !app.outage.endedAt) {
    const since = when(Date.parse(app.outage.startedAt))
    return { text: `Failing since ${since}`, tone: "bad" } as const
  }
  if (!app.lastTry.ok)
    return { text: "The last event failed", tone: "bad" } as const
  const since = app.outage?.endedAt
    ? ` since ${when(Date.parse(app.outage.endedAt))}`
    : ""
  return { text: `Working${since}`, tone: "good" } as const
}
