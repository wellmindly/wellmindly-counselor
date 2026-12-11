import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatDate, formatDayAndClock, formatDayHeading, formatRelativeDay, formatSessionTime, formatTimeRange, suggestedTimeZone } from '../src/utils/time.ts';

// 2026-12-01T12:00:00Z is 17:30 in Kolkata and 07:00 in New York.
const noon = '2026-12-01T12:00:00Z';

test('dates read as weekday, day, month name, year', () => {
  assert.equal(formatDate(noon, 'Asia/Kolkata'), 'Tue 1 Dec 2026');
  assert.equal(formatDate('2026-12-01T20:00:00Z', 'Asia/Kolkata'), 'Wed 2 Dec 2026');
  assert.equal(formatDate('nope', 'UTC'), 'Unknown date');
});

test('session time is in the counselor zone with no zone label', () => {
  assert.equal(formatSessionTime(noon, 'Asia/Kolkata'), 'Tue 1 Dec 2026 · 5:30 PM');
  assert.equal(formatSessionTime(noon, 'America/New_York'), 'Tue 1 Dec 2026 · 7:00 AM');
  assert.equal(formatSessionTime(noon, 'UTC'), 'Tue 1 Dec 2026 · 12:00 PM');
});

test('UTC is added in brackets only when asked and only for non-UTC zones', () => {
  assert.equal(formatSessionTime(noon, 'Asia/Kolkata', { utc: true }), 'Tue 1 Dec 2026 · 5:30 PM (12:00 UTC)');
  assert.equal(formatSessionTime(noon, 'UTC', { utc: true }), 'Tue 1 Dec 2026 · 12:00 PM');
});

test('a range drops the date from the end when it is the same local day', () => {
  assert.equal(formatTimeRange(noon, '2026-12-01T13:00:00Z', 'Asia/Kolkata'), 'Tue 1 Dec 2026 · 5:30 PM → 6:30 PM');
  assert.equal(
    formatTimeRange('2026-12-01T18:00:00Z', '2026-12-01T19:00:00Z', 'Asia/Kolkata'),
    'Tue 1 Dec 2026 · 11:30 PM → Wed 2 Dec 2026 · 12:30 AM'
  );
});

test('the browser zone is only offered when the saved zone is the UTC default', () => {
  assert.equal(suggestedTimeZone('UTC', 'Asia/Kolkata'), 'Asia/Kolkata');
  assert.equal(suggestedTimeZone('UTC', 'Asia/Calcutta'), 'Asia/Kolkata');
  assert.equal(suggestedTimeZone('Etc/UTC', 'America/New_York'), 'America/New_York');
  assert.equal(suggestedTimeZone('UTC', 'UTC'), null);
  assert.equal(suggestedTimeZone('Europe/London', 'Asia/Kolkata'), null);
  assert.equal(suggestedTimeZone('UTC', 'Not/AZone'), null);
  assert.equal(suggestedTimeZone(undefined, 'Asia/Kolkata'), null);
});

test('relative day labels read inside a sentence, in the counselor zone', () => {
  const now = Date.parse('2026-12-10T10:00:00Z');
  assert.equal(formatRelativeDay('2026-12-10T01:00:00Z', 'UTC', now), 'today');
  assert.equal(formatRelativeDay('2026-12-09T23:00:00Z', 'UTC', now), 'yesterday');
  assert.equal(formatRelativeDay('2026-12-11T09:00:00Z', 'UTC', now), 'tomorrow');
  assert.equal(formatRelativeDay('2026-12-03T09:00:00Z', 'UTC', now), 'Thu 3 Dec');
  assert.equal(formatRelativeDay('2025-12-03T09:00:00Z', 'UTC', now), 'Wed 3 Dec 2025');
  // 23:00 UTC on the 9th is already the 10th in Kolkata.
  assert.equal(formatRelativeDay('2026-12-09T23:00:00Z', 'Asia/Kolkata', now), 'today');
});

/* Today / Tomorrow / Yesterday compare calendar days in the counselor's zone.
   On the nights clocks change a day is 23 or 25 hours long, so "now ± 24 h"
   lands on the wrong date. Each case sits half an hour before midnight. */

test('DST starts, America/New_York (Sun 8 Mar 2026 has 23 hours)', () => {
  const now = Date.parse('2026-03-08T04:30:00Z'); // Sat 7 Mar, 11:30 PM EST
  const tz = 'America/New_York';
  assert.equal(formatRelativeDay('2026-03-09T03:15:00Z', tz, now), 'tomorrow'); // Sun 8 Mar, 11:15 PM EDT
  assert.equal(formatDayHeading('2026-03-09T03:15:00Z', tz, now), 'Tomorrow · Sun 8 Mar');
  assert.equal(formatRelativeDay('2026-03-09T05:00:00Z', tz, now), 'Mon 9 Mar'); // two days on
  assert.equal(formatRelativeDay('2026-03-07T04:45:00Z', tz, now), 'yesterday'); // Fri 6 Mar, 11:45 PM EST
});

test('DST ends, America/New_York (Sun 1 Nov 2026 has 25 hours)', () => {
  const now = Date.parse('2026-11-02T04:30:00Z'); // Sun 1 Nov, 11:30 PM EST
  const tz = 'America/New_York';
  assert.equal(formatRelativeDay('2026-11-01T03:45:00Z', tz, now), 'yesterday'); // Sat 31 Oct, 11:45 PM EDT
  assert.equal(formatDayHeading('2026-11-01T03:45:00Z', tz, now), 'Yesterday · Sat 31 Oct');
  assert.equal(formatRelativeDay('2026-11-01T04:30:00Z', tz, now), 'today'); // Sun 1 Nov, 12:30 AM EDT
  assert.equal(formatDayAndClock('2026-11-02T05:30:00Z', tz, now), 'Tomorrow, 12:30 AM');
});

test('DST starts, Europe/London (Sun 29 Mar 2026 has 23 hours)', () => {
  const now = Date.parse('2026-03-28T23:30:00Z'); // Sat 28 Mar, 11:30 PM GMT
  const tz = 'Europe/London';
  assert.equal(formatRelativeDay('2026-03-29T22:15:00Z', tz, now), 'tomorrow'); // Sun 29 Mar, 11:15 PM BST
  assert.equal(formatDayAndClock('2026-03-29T22:15:00Z', tz, now), 'Tomorrow, 11:15 PM');
  assert.equal(formatRelativeDay('2026-03-29T23:15:00Z', tz, now), 'Mon 30 Mar');
});

test('DST ends, Europe/London (Sun 25 Oct 2026 has 25 hours)', () => {
  const now = Date.parse('2026-10-25T23:30:00Z'); // Sun 25 Oct, 11:30 PM GMT
  const tz = 'Europe/London';
  assert.equal(formatRelativeDay('2026-10-24T22:45:00Z', tz, now), 'yesterday'); // Sat 24 Oct, 11:45 PM BST
  assert.equal(formatDayHeading('2026-10-24T22:45:00Z', tz, now), 'Yesterday · Sat 24 Oct');
  assert.equal(formatRelativeDay('2026-10-24T23:30:00Z', tz, now), 'today'); // Sun 25 Oct, 12:30 AM BST
});

test('Asia/Kolkata has no DST: plain calendar days around midnight', () => {
  const now = Date.parse('2026-12-01T18:00:00Z'); // Tue 1 Dec, 11:30 PM IST
  const tz = 'Asia/Kolkata';
  assert.equal(formatRelativeDay('2026-12-01T18:45:00Z', tz, now), 'tomorrow'); // Wed 2 Dec, 12:15 AM
  assert.equal(formatRelativeDay('2026-11-30T18:00:00Z', tz, now), 'yesterday'); // Mon 30 Nov, 11:30 PM
  assert.equal(formatRelativeDay('2026-11-30T18:45:00Z', tz, now), 'today'); // Tue 1 Dec, 12:15 AM
  assert.equal(formatDayHeading('2026-12-02T18:45:00Z', tz, now), 'Thu 3 Dec');
});

test('a new year still reads as tomorrow', () => {
  const now = Date.parse('2026-12-31T23:30:00Z');
  assert.equal(formatDayHeading('2027-01-01T09:00:00Z', 'UTC', now), 'Tomorrow · Fri 1 Jan 2027');
});
