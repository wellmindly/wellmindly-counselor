import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  bookableSlots,
  copyDayTo,
  emptyWeek,
  hasNoHours,
  formatMinutes,
  rulesFromWeek,
  validateRanges,
  weekFromRules,
  zoneOffsetMinutes,
  type Rule,
} from '../src/utils/weeklyHours.ts';

const IST = 330;
const NY = -300;
const weekdays = [1, 2, 3, 4, 5];

test('zone offsets', () => {
  assert.equal(zoneOffsetMinutes('Asia/Kolkata', new Date('2026-12-01T00:00:00Z')), 330);
  assert.equal(zoneOffsetMinutes('America/New_York', new Date('2026-12-01T00:00:00Z')), -300);
  assert.equal(zoneOffsetMinutes('America/New_York', new Date('2026-07-01T00:00:00Z')), -240);
  assert.equal(zoneOffsetMinutes('UTC'), 0);
});

test('no stored rules reads as closed every day', () => {
  const week = weekFromRules([], IST);
  assert.equal(week.every((d) => d.length === 0), true);
  assert.equal(hasNoHours([]), true);
  assert.deepEqual(bookableSlots([], Date.UTC(2026, 11, 7), Date.UTC(2026, 11, 14)), []);
});

test('a weekday without a rule is closed while the others keep their hours', () => {
  const rules: Rule[] = [{ dayOfWeek: 1, startTime: '09:00', endTime: '11:00' }];
  const week = weekFromRules(rules, 0);
  assert.deepEqual(week[1], [{ start: 540, end: 660 }]);
  assert.equal(week.filter((d) => d.length > 0).length, 1);
  assert.equal(hasNoHours(rules), false);
  // Only off markers: nothing bookable.
  assert.equal(hasNoHours(rulesFromWeek(emptyWeek(), IST).rules), true);
});

test('copying a day replaces the target days and leaves the rest alone', () => {
  const week = emptyWeek();
  week[1] = [{ start: 540, end: 720 }, { start: 780, end: 1020 }];
  week[3] = [{ start: 600, end: 660 }];
  week[6] = [{ start: 480, end: 540 }];
  const copied = copyDayTo(week, 1, [1, 2, 3, 4, 5]);
  for (const d of [1, 2, 3, 4, 5]) assert.deepEqual(copied[d], week[1]);
  assert.deepEqual(copied[6], week[6]);
  assert.deepEqual(copied[0], []);
  // A copy, not shared objects: editing one day leaves the source alone.
  copied[2][0].start = 0;
  assert.equal(week[1][0].start, 540);
});

test('Mon-Fri 9-17 in Kolkata is stored as 03:30-11:30 UTC on those days, other days off', () => {
  const week = emptyWeek();
  for (const d of weekdays) week[d] = [{ start: 9 * 60, end: 17 * 60 }];
  const { rules, dropped } = rulesFromWeek(week, IST);
  assert.deepEqual(dropped, []);
  assert.equal(rules.length, 7);
  assert.deepEqual(rules.find((r) => r.dayOfWeek === 1), { dayOfWeek: 1, startTime: '03:30', endTime: '11:30' });
  assert.deepEqual(rules.find((r) => r.dayOfWeek === 0), { dayOfWeek: 0, startTime: '00:00', endTime: '00:30' });
  assert.deepEqual(rules.find((r) => r.dayOfWeek === 6), { dayOfWeek: 6, startTime: '00:00', endTime: '00:30' });
});

test('off days stay off: the marker rule yields no slots', () => {
  const week = emptyWeek();
  week[1] = [{ start: 9 * 60, end: 12 * 60 }];
  const { rules } = rulesFromWeek(week, 0);
  // 2026-12-06 is a Sunday; 2026-12-07 a Monday.
  const sunday = bookableSlots(rules, Date.UTC(2026, 11, 6), Date.UTC(2026, 11, 7));
  const monday = bookableSlots(rules, Date.UTC(2026, 11, 7), Date.UTC(2026, 11, 8));
  assert.equal(sunday.length, 0);
  assert.deepEqual(monday.map((s) => new Date(s.start).toISOString()), [
    '2026-12-07T09:00:00.000Z',
    '2026-12-07T10:00:00.000Z',
    '2026-12-07T11:00:00.000Z',
  ]);
});

test('round trip: week -> rules -> week is unchanged (Kolkata, New York, UTC)', () => {
  for (const offset of [IST, NY, 0, 120, 345]) {
    const week = emptyWeek();
    week[1] = [{ start: 9 * 60, end: 12 * 60 }, { start: 14 * 60, end: 17 * 60 }];
    week[3] = [{ start: 10 * 60 + 30, end: 13 * 60 + 30 }];
    week[6] = [{ start: 8 * 60, end: 9 * 60 }];
    const { rules, dropped } = rulesFromWeek(week, offset);
    assert.deepEqual(dropped, [], `offset ${offset}`);
    assert.deepEqual(weekFromRules(rules, offset), week, `offset ${offset}`);
  }
});

test('student-side slots equal the counselor local hours in two zones', () => {
  const week = emptyWeek();
  week[2] = [{ start: 9 * 60, end: 11 * 60 }]; // Tuesday 9-11 local
  for (const [tz, offset] of [['Asia/Kolkata', IST], ['America/New_York', NY]] as const) {
    const { rules } = rulesFromWeek(week, offset);
    // Tuesday 2026-12-01 local, as a window of instants.
    const from = Date.UTC(2026, 11, 1) - offset * 60000;
    const slots = bookableSlots(rules, from, from + 24 * 3600000);
    const local = slots.map((s) =>
      new Date(s.start).toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' })
    );
    assert.deepEqual(local, ['9:00 AM', '10:00 AM'], tz);
  }
});

test('an hour that ends at UTC midnight cannot be stored and is reported', () => {
  const week = emptyWeek();
  // 18:00-19:00 in New York (UTC-5) is 23:00-00:00 UTC.
  week[2] = [{ start: 17 * 60, end: 19 * 60 }];
  const { rules, dropped } = rulesFromWeek(week, NY);
  assert.deepEqual(dropped, [{ day: 2, start: 18 * 60 }]);
  const tue = rules.find((r) => r.dayOfWeek === 2) as Rule;
  assert.deepEqual(tue, { dayOfWeek: 2, startTime: '22:00', endTime: '23:00' });
});

test('stored rules always satisfy the API: HH:MM, end after start, end at most 23:59', () => {
  const week = emptyWeek();
  for (let d = 0; d < 7; d++) week[d] = [{ start: 0, end: 24 * 60 }];
  for (const offset of [IST, NY, 0]) {
    const { rules } = rulesFromWeek(week, offset);
    for (const r of rules) {
      assert.match(r.startTime, /^([01]\d|2[0-3]):[0-5]\d$/);
      assert.match(r.endTime, /^([01]\d|2[0-3]):[0-5]\d$/);
      assert.ok(r.endTime > r.startTime);
    }
  }
});

test('validation', () => {
  assert.equal(validateRanges([{ start: 540, end: 600 }]), null);
  assert.match(validateRanges([{ start: 600, end: 540 }]) || '', /after/);
  assert.match(validateRanges([{ start: 540, end: 570 }]) || '', /1 hour/);
  assert.match(validateRanges([{ start: 540, end: 720 }, { start: 660, end: 780 }]) || '', /overlap/);
});

test('minutes read as clock times', () => {
  assert.equal(formatMinutes(540), '9:00 AM');
  assert.equal(formatMinutes(13 * 60 + 30), '1:30 PM');
  assert.equal(formatMinutes(1440), '12:00 AM');
  assert.equal(formatMinutes(0), '12:00 AM');
});
