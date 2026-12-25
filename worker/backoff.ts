const MINUTE = 60_000;

/** The waits between tries. When they run out, the delivery is dead. */
export const retryWaits = {
  standard: [
    5_000, 15_000, 30_000, MINUTE, 2 * MINUTE, 5 * MINUTE,
    10 * MINUTE, 10 * MINUTE, 10 * MINUTE, 10 * MINUTE, 10 * MINUTE,
  ],
  demo: [2_000, 5_000, 15_000, 30_000],
};

export type RetryProfile = keyof typeof retryWaits;

/** Milliseconds to wait after a failed try, or undefined when that was the last one. */
export function nextWait(profile: RetryProfile, attempt: number, random = Math.random()) {
  const wait = retryWaits[profile][attempt - 1];
  // ±20%, so deliveries that failed together don't all come back together.
  return wait && Math.round(wait * (0.8 + random * 0.4));
}
