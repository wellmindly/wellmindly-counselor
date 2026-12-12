/**
 * The server's clock, as seen from this device.
 *
 * Join windows ("Join opens at ..."), "Starts in ..." and the Today / Tomorrow labels used to run
 * on the device clock, so a laptop a few minutes (or an hour) off showed the Join button too early,
 * too late or not at all. GET /counselors/me/sessions returns `meta.serverTime` (ISO); when it
 * loads we keep `offset = serverTime - Date.now()` and read "now" as `Date.now() + offset`.
 *
 * The offset includes the response's travel time, a fraction of a second, which is fine for
 * minute-level labels. No other module state: one number and its listeners.
 */

/** Larger differences are not trusted (see serverOffsetFrom). */
export const MAX_SERVER_SKEW_MS = 24 * 60 * 60 * 1000;

let offsetMs = 0;
const listeners = new Set<() => void>();

/**
 * The offset to apply to Date.now(), from a response body's `meta.serverTime`. Falls back to 0
 * (the device clock, as before) when the value is missing or not a date, as on an older backend,
 * and when it is more than 24 h away: a device can be off by minutes or hours (a wrong zone set
 * as local time), but a day or more is far more likely a stale or broken response than a real
 * clock error, and trusting it would move every label by days.
 */
export function serverOffsetFrom(body: unknown, deviceNowMs: number = Date.now()): number {
  const serverTime = (body as { meta?: { serverTime?: unknown } } | null | undefined)?.meta?.serverTime;
  if (typeof serverTime !== 'string') return 0;
  const serverMs = Date.parse(serverTime);
  if (!Number.isFinite(serverMs)) return 0;
  const offset = serverMs - deviceNowMs;
  return Math.abs(offset) > MAX_SERVER_SKEW_MS ? 0 : offset;
}

/** Call with the body of a GET /counselors/me/sessions response (`res.data`). */
export function syncServerClock(body: unknown, deviceNowMs: number = Date.now()): void {
  const next = serverOffsetFrom(body, deviceNowMs);
  if (next === offsetMs) return;
  offsetMs = next;
  listeners.forEach((fn) => fn());
}

/** Current time in ms on the server's clock (the device clock until a sessions list has loaded). */
export function serverNow(): number {
  return Date.now() + offsetMs;
}

export function serverOffsetMs(): number {
  return offsetMs;
}

/** Notified when the offset changes, so clocks on screen update at once. Returns an unsubscribe. */
export function onServerClockChange(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
