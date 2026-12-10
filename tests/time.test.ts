import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatDate, formatRelativeDay, formatSessionTime, formatTimeRange, suggestedTimeZone } from '../src/utils/time.ts';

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
