/**
 * Weekly hours: converting between what a counselor edits (hours in their own
 * time zone) and what `PUT /counselors/me/availability` stores.
 *
 * How the backend uses the stored rows (src/services/slotGenerator.ts):
 *  - A rule is { dayOfWeek, startTime, endTime } in UTC, dayOfWeek being the UTC
 *    weekday (0 = Sunday). Slots are one hour long, counted from startTime, and
 *    a slot is only offered when it ends on or before endTime.
 *  - A UTC weekday with no rule at all is closed: no slots. (Older backends
 *    fell back to 08:00-18:00 UTC there, so an "off" day is still stored as a
 *    rule too short to hold a slot, OFF_RULE below, which is closed under both.)
 *  - endTime must be HH:MM up to 23:59, so a slot ending exactly at UTC midnight
 *    cannot be stored. Those hours are reported as `dropped`, never silently lost.
 *
 * Offsets are applied as one fixed number (the zone's offset right now), because
 * the stored rows are UTC and carry no daylight-saving rule.
 */

export interface Rule {
  dayOfWeek: number;
  startTime: string;
  endTime: string;
}

/** Minutes from local midnight. `end` may pass 1440 for an hour that crosses midnight. */
export interface Range {
  start: number;
  end: number;
}

/** Index 0 = Sunday ... 6 = Saturday, local weekdays. */
export type WeekHours = Range[][];

export const SLOT_MINUTES = 60;
const DAY = 1440;
const WEEK = 7 * DAY;

/** Stored for a day with no hours: valid for the API, too short for a 1-hour slot. */
export const OFF_RULE = { startTime: '00:00', endTime: '00:30' };

export const emptyWeek = (): WeekHours => Array.from({ length: 7 }, () => []);

const toMinutes = (hhmm: string): number => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

const toHHMM = (minutes: number): string =>
  `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

const mod = (n: number, m: number) => ((n % m) + m) % m;

/** Minutes the zone is ahead of UTC at `at` (Asia/Kolkata: 330, America/New_York in December: -300). */
export const zoneOffsetMinutes = (tz: string, at: Date = new Date()): number => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }).formatToParts(at);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour') % 24, get('minute'), get('second'));
  return Math.round((asUtc - Math.floor(at.getTime() / 1000) * 1000) / 60000);
};

/** "9:00 AM". 1440 reads "12:00 AM" (end of day). */
export const formatMinutes = (minutes: number): string => {
  const h = Math.floor(minutes / 60) % 24;
  const m = minutes % 60;
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
};

/** Start of every one-hour slot the server offers for a UTC weekday, in minutes from UTC midnight. */
const slotStartsForUtcDay = (rulesOfDay: Rule[] | undefined): number[] => {
  // No rule for the day means closed.
  const windows = (rulesOfDay || []).map((r) => ({ start: toMinutes(r.startTime), end: toMinutes(r.endTime) }));
  const out: number[] = [];
  for (const w of windows) {
    for (let t = w.start; t + SLOT_MINUTES <= w.end; t += SLOT_MINUTES) out.push(t);
  }
  return out;
};

const groupByDay = (rules: Rule[]): Map<number, Rule[]> => {
  const byDay = new Map<number, Rule[]>();
  for (const r of rules) byDay.set(r.dayOfWeek, [...(byDay.get(r.dayOfWeek) || []), r]);
  return byDay;
};

/**
 * The slots the server offers, as instants, for [fromMs, toMs): same rules as
 * the backend (per-UTC-day rules; a day without any rule is closed).
 */
export const bookableSlots = (rules: Rule[], fromMs: number, toMs: number): { start: number; end: number }[] => {
  const byDay = groupByDay(rules);
  const out: { start: number; end: number }[] = [];
  const firstDay = Math.floor(fromMs / (DAY * 60000)) - 1;
  const lastDay = Math.floor(toMs / (DAY * 60000));
  for (let day = firstDay; day <= lastDay; day++) {
    const dayStart = day * DAY * 60000;
    const weekday = new Date(dayStart).getUTCDay();
    for (const t of slotStartsForUtcDay(byDay.get(weekday))) {
      const start = dayStart + t * 60000;
      if (start >= fromMs && start < toMs) out.push({ start, end: start + SLOT_MINUTES * 60000 });
    }
  }
  return out.sort((a, b) => a.start - b.start);
};

/** Stored rules to the local weekly view, for a zone `offsetMin` minutes ahead of UTC. */
export const weekFromRules = (rules: Rule[], offsetMin: number): WeekHours => {
  const byDay = groupByDay(rules);
  const starts: number[] = [];
  for (let utcDay = 0; utcDay < 7; utcDay++) {
    for (const t of slotStartsForUtcDay(byDay.get(utcDay))) {
      starts.push(mod(utcDay * DAY + t + offsetMin, WEEK));
    }
  }
  starts.sort((a, b) => a - b);
  const week = emptyWeek();
  for (const s of starts) {
    const day = Math.floor(s / DAY);
    const minute = s % DAY;
    const ranges = week[day];
    const last = ranges[ranges.length - 1];
    if (last && last.end === minute) last.end = minute + SLOT_MINUTES;
    else ranges.push({ start: minute, end: minute + SLOT_MINUTES });
  }
  return week;
};

export interface DroppedHour {
  /** Local weekday, 0 = Sunday. */
  day: number;
  start: number;
}

/**
 * The local weekly view to the rules to store, for a zone `offsetMin` ahead of
 * UTC. Every UTC weekday gets at least one rule (OFF_RULE when it has no hours).
 */
export const rulesFromWeek = (week: WeekHours, offsetMin: number): { rules: Rule[]; dropped: DroppedHour[] } => {
  const utcStarts: number[][] = Array.from({ length: 7 }, () => []);
  const dropped: DroppedHour[] = [];
  week.forEach((ranges, day) => {
    for (const r of ranges) {
      for (let t = r.start; t + SLOT_MINUTES <= r.end; t += SLOT_MINUTES) {
        const utc = mod(day * DAY + t - offsetMin, WEEK);
        const utcDay = Math.floor(utc / DAY);
        const minute = utc % DAY;
        // The API cannot store an end of 24:00, so an hour ending at UTC midnight is out.
        if (minute + SLOT_MINUTES >= DAY) dropped.push({ day, start: t });
        else if (!utcStarts[utcDay].includes(minute)) utcStarts[utcDay].push(minute);
      }
    }
  });
  const rules: Rule[] = [];
  utcStarts.forEach((starts, utcDay) => {
    if (starts.length === 0) {
      rules.push({ dayOfWeek: utcDay, ...OFF_RULE });
      return;
    }
    starts.sort((a, b) => a - b);
    let runStart = starts[0];
    let prev = starts[0];
    const flush = () => rules.push({ dayOfWeek: utcDay, startTime: toHHMM(runStart), endTime: toHHMM(prev + SLOT_MINUTES) });
    for (const s of starts.slice(1)) {
      if (s === prev + SLOT_MINUTES) {
        prev = s;
        continue;
      }
      flush();
      runStart = s;
      prev = s;
    }
    flush();
  });
  return { rules, dropped };
};

/** Problems with one local weekday's ranges, or null when they are fine. */
export const validateRanges = (ranges: Range[]): string | null => {
  for (const r of ranges) {
    if (r.end <= r.start) return 'End time must be after the start time.';
    if (r.end - r.start < SLOT_MINUTES) return 'Each block of hours must be at least 1 hour, since sessions are 1 hour.';
  }
  const sorted = [...ranges].sort((a, b) => a.start - b.start);
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i].start < sorted[i - 1].end) return 'These hours overlap.';
  }
  return null;
};

export const sameWeek = (a: WeekHours, b: WeekHours): boolean => {
  const norm = (w: WeekHours) => JSON.stringify(w.map((d) => [...d].sort((x, y) => x.start - y.start)));
  return norm(a) === norm(b);
};

/** True when the stored rules offer no bookable hour in any week. */
export const hasNoHours = (rules: Rule[]): boolean => weekFromRules(rules, 0).every((d) => d.length === 0);

/** Week with `from`'s hours copied onto each day in `to` (local weekdays, 0 = Sunday). */
export const copyDayTo = (week: WeekHours, from: number, to: number[]): WeekHours =>
  week.map((ranges, day) => (to.includes(day) && day !== from ? week[from].map((r) => ({ ...r })) : ranges));
