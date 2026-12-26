/** Calls one of our own API routes. `error` is ready to show to a person. */
export async function callApi<Data = unknown>(
  method: string,
  path: string,
  body?: unknown
): Promise<{ data?: Data; error?: string; status?: number }> {
  try {
    const response = await fetch(`/api${path}`, {
      method,
      body: body === undefined ? undefined : JSON.stringify(body),
    })
    const { status } = response
    const data = await response.json()
    if (response.ok) return { data, status }
    return { error: data.error ?? "Something went wrong. Try again.", status }
  } catch {
    return { error: "Can’t reach Missing Events. Check your connection." }
  }
}

interface Resent {
  resent: string[]
  skipped: string[]
}

export const resend = (target: object) =>
  callApi<Resent>("POST", "/deliveries/replay", target)
