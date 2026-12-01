/**
 * Time helpers shared by the dashboard, sessions and availability pages.
 *
 * The platform schedules everything in UTC (the slot generator, the student
 * booking screen and this portal's availability grid all speak UTC), so UTC
 * stays the reference on every label. What used to be missing is the
 * counselor's own clock: the Profile page lets a counselor pick a "Primary Time
 * Zone", but nothing read it, so a counselor in India saw "15:00 GMT" and had
 * to do the +5:30 in their head for every appointment. These helpers add the
 * local reading next to the UTC one whenever the two differ.
 */

/** Browsers still report the legacy alias for India; the API and our options use the canonical name. */
const TZ_ALIASES: Record<string, string> = {
  'Asia/Calcutta': 'Asia/Kolkata',
};

export const canonicalTimeZone = (tz?: string | null): string => {
  if (!tz) return 'UTC';
  return TZ_ALIASES[tz] || tz;
};

const isValidTimeZone = (tz: string): boolean => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

/** A usable IANA zone for formatting; falls back to UTC for empty or unknown values. */
export const resolveTimeZone = (tz?: string | null): string => {
  const canonical = canonicalTimeZone(tz);
  return isValidTimeZone(canonical) ? canonical : 'UTC';
};

export const isUtcZone = (tz: string): boolean => tz === 'UTC' || tz === 'Etc/UTC' || tz === 'GMT';

/** The browser's zone, canonicalised, for pre-filling the onboarding form. */
export const detectBrowserTimeZone = (): string => {
  try {
    return canonicalTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
  } catch {
    return 'UTC';
  }
};

export const TIMEZONE_OPTIONS: { value: string; label: string }[] = [
  { value: 'Asia/Kolkata', label: 'Asia/Kolkata (IST)' },
  { value: 'Asia/Dubai', label: 'Asia/Dubai (GST)' },
  { value: 'America/New_York', label: 'America/New_York (EST)' },
  { value: 'Europe/London', label: 'Europe/London (GMT)' },
  { value: 'UTC', label: 'UTC Standard' },
];

/**
 * The options for a time-zone <select>, with `current` added when it is not one
 * of the presets. Without that, a controlled <select> whose value matches no
 * option renders the first option ("Asia/Kolkata") while state still holds the
 * real value, so the form showed one zone and saved another.
 */
export const timezoneOptionsFor = (current?: string | null) => {
  const value = canonicalTimeZone(current);
  if (!value || TIMEZONE_OPTIONS.some((o) => o.value === value)) return TIMEZONE_OPTIONS;
  return [{ value, label: value }, ...TIMEZONE_OPTIONS];
};

const zoneAbbreviation = (date: Date, tz: string): string => {
  const part = new Intl.DateTimeFormat('en-US', { timeZone: tz, timeZoneName: 'short' })
    .formatToParts(date)
    .find((p) => p.type === 'timeZoneName');
  return part?.value || tz;
};

/** "15:00 UTC" */
export const formatUtcClock = (date: Date): string =>
  `${String(date.getUTCHours()).padStart(2, '0')}:${String(date.getUTCMinutes()).padStart(2, '0')} UTC`;

/** "8:30 PM GMT+5:30" in the given zone. */
export const formatZonedClock = (date: Date, tz: string): string =>
  `${date.toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' })} ${zoneAbbreviation(date, tz)}`;

/**
 * Session start for display, e.g.
 *   UTC counselor:   "Wed, Nov 11, 2026 · 15:00 UTC"
 *   IST counselor:   "Wed, Nov 11, 2026 · 8:30 PM GMT+5:30 (15:00 UTC)"
 * The date is the one in the counselor's zone, since that is the day they attend.
 */
export const formatSessionTime = (iso: string, tz?: string | null): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Unknown time';
  const zone = resolveTimeZone(tz);
  const day = date.toLocaleDateString('en-US', {
    timeZone: zone,
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
  if (isUtcZone(zone)) return `${day} · ${formatUtcClock(date)}`;
  return `${day} · ${formatZonedClock(date, zone)} (${formatUtcClock(date)})`;
};

/**
 * A start/end pair for display, in the counselor's zone with the zone shown.
 * Same local day: "Mon, Nov 30, 2026 · 5:30 AM GMT+5:30 (00:00 UTC) → 6:30 AM GMT+5:30 (01:00 UTC)".
 * The end drops the date when it falls on the same day as the start.
 */
export const formatTimeRange = (startIso: string, endIso: string, tz?: string | null): string => {
  const start = new Date(startIso);
  const end = new Date(endIso);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 'Unknown time';
  const zone = resolveTimeZone(tz);
  const dayKey = (d: Date) => d.toLocaleDateString('en-US', { timeZone: zone });
  const from = formatSessionTime(startIso, zone);
  const to = dayKey(start) === dayKey(end)
    ? isUtcZone(zone)
      ? formatUtcClock(end)
      : `${formatZonedClock(end, zone)} (${formatUtcClock(end)})`
    : formatSessionTime(endIso, zone);
  return `${from} → ${to}`;
};

/** "2026-12-02": the calendar day of an instant in the given zone, used to group by day. */
export const dayKeyInZone = (iso: string | Date, tz?: string | null): string => {
  const date = iso instanceof Date ? iso : new Date(iso);
  if (Number.isNaN(date.getTime())) return 'unknown';
  return date.toLocaleDateString('en-CA', { timeZone: resolveTimeZone(tz) });
};

/** "Today · Tue 1 Dec", "Tomorrow · Wed 2 Dec", "Yesterday · ...", else "Fri 20 Nov" (+ year when not this year). */
export const formatDayHeading = (iso: string, tz: string | null | undefined, nowMs: number): string => {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return 'Unknown date';
  const zone = resolveTimeZone(tz);
  const now = new Date(nowMs);
  const thisYear = now.toLocaleDateString('en-CA', { timeZone: zone, year: 'numeric' });
  const sameYear = date.toLocaleDateString('en-CA', { timeZone: zone, year: 'numeric' }) === thisYear;
  const label = date
    .toLocaleDateString('en-GB', {
      timeZone: zone,
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      ...(sameYear ? {} : { year: 'numeric' }),
    })
    .replace(',', '');
  const key = dayKeyInZone(date, zone);
  const DAY = 24 * 60 * 60 * 1000;
  if (key === dayKeyInZone(now, zone)) return `Today · ${label}`;
  if (key === dayKeyInZone(new Date(nowMs + DAY), zone)) return `Tomorrow · ${label}`;
  if (key === dayKeyInZone(new Date(nowMs - DAY), zone)) return `Yesterday · ${label}`;
  return label;
};

/** "5:30 PM" in the given zone (the zone itself is named once, at the top of the page). */
export const formatClock = (iso: string | Date, tz?: string | null): string => {
  const date = iso instanceof Date ? iso : new Date(iso);
  if (Number.isNaN(date.getTime())) return '--:--';
  return date.toLocaleTimeString('en-US', { timeZone: resolveTimeZone(tz), hour: 'numeric', minute: '2-digit' });
};

/** "Asia/Kolkata (GMT+5:30)" for the line that tells the counselor which clock the page uses. */
export const describeTimeZone = (tz?: string | null, at: Date = new Date()): string => {
  const zone = resolveTimeZone(tz);
  return isUtcZone(zone) ? 'UTC' : `${zone.replace(/_/g, ' ')} (${zoneAbbreviation(at, zone)})`;
};

const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`;

/** "6 min", "2 h 10 min", "3 days": a duration for countdowns. */
const describeSpan = (ms: number): string => {
  const mins = Math.max(0, Math.round(ms / 60000));
  if (mins < 60) return `${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return mins % 60 ? `${hours} h ${mins % 60} min` : `${hours} h`;
  return plural(Math.round(hours / 24), 'day');
};

/** Relative wording for a session: "Starts in 6 min", "Started 12 min ago", "Ended 2 h ago". */
export const describeSessionTiming = (startMs: number, endMs: number, nowMs: number): string => {
  if (nowMs < startMs) {
    return startMs - nowMs < 60000 ? 'Starting now' : `Starts in ${describeSpan(startMs - nowMs)}`;
  }
  if (nowMs < endMs) return `Started ${describeSpan(nowMs - startMs)} ago`;
  return `Ended ${describeSpan(nowMs - endMs)} ago`;
};

/** "Today, 5:08 PM" / "Yesterday, 6:04 AM" / "Mon 30 Nov, 6:04 AM". */
export const formatDayAndClock = (iso: string, tz: string | null | undefined, nowMs: number): string => {
  const day = formatDayHeading(iso, tz, nowMs).split(' · ')[0];
  return `${day}, ${formatClock(iso, tz)}`;
};
