import { lookup } from "node:dns/promises"
import { isIP } from "node:net"

import { checkAddress } from "@/lib/check-address"
import { isPublicAddress } from "@/lib/net/safe-fetch"

async function validateAppUrl(address: string): Promise<string | undefined> {
  const formatError = checkAddress(address)
  if (formatError) return formatError

  const parsed = new URL(address)
  if (parsed.username || parsed.password) {
    return "The address can’t contain a username or password."
  }

  const host = parsed.hostname.replace(/^\[|\]$/g, "")
  if (isIP(host)) {
    return isPublicAddress(host)
      ? undefined
      : "This address is on a private network, so we can’t reach it. Use a public https address."
  }

  try {
    const resolved = await lookup(host, { all: true })
    if (
      resolved.length === 0 ||
      !resolved.every(({ address }) => isPublicAddress(address))
    ) {
      return "This address resolves to a private network, so we can’t reach it. Use a public https address."
    }
  } catch {
    return "Could not resolve that hostname. Double-check the address and try again."
  }
}

const isWholeNumber = (
  value: unknown,
  min: number,
  max: number
): value is number =>
  typeof value === "number" &&
  Number.isInteger(value) &&
  value >= min &&
  value <= max

/**
 * Checks the settings someone typed for an app. `builtInUrl` is a demo app's own
 * address: it can't change, because the worker trusts it without checking.
 */
export async function readAppSettings(
  body: Record<string, unknown>,
  builtInUrl?: string
) {
  const name = typeof body.name === "string" ? body.name.trim() : ""
  if (!name) return { error: "Name is required" }
  // Postgres can't store a NUL character, and no name needs the others.
  if (name.length > 60 || /\p{Cc}/u.test(name)) {
    return { error: "Name must be plain text, up to 60 characters" }
  }

  const url = typeof body.url === "string" ? body.url.trim() : ""
  if (!url) return { error: "URL is required" }
  if (url.length > 2048) return { error: "This address is too long" }
  if (builtInUrl === undefined) {
    const error = await validateAppUrl(url)
    if (error) return { error }
  } else if (url !== builtInUrl) {
    return { error: "The address of a built-in demo app can’t change." }
  }

  const {
    timeout_ms = 5000,
    max_concurrency = 5,
    retry_profile = "standard",
  } = body
  if (!isWholeNumber(timeout_ms, 1000, 30_000)) {
    return { error: "Timeout must be between 1 and 30 seconds" }
  }
  if (!isWholeNumber(max_concurrency, 1, 20)) {
    return { error: "Events at once must be between 1 and 20" }
  }
  if (retry_profile !== "standard" && retry_profile !== "demo") {
    return { error: "Retry profile must be standard or demo" }
  }
  return {
    settings: {
      name,
      url,
      timeout_ms,
      max_concurrency,
      retry_profile: retry_profile as "standard" | "demo",
    },
  }
}
