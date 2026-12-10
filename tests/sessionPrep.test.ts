import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prepFor } from '../src/utils/sessionPrep.ts';

const DAY = 24 * 60 * 60 * 1000;
const T = Date.parse('2026-12-10T10:00:00Z');
const at = (ms: number) => new Date(ms).toISOString();
const sess = (id: string, studentId: string, start: number, extra: Record<string, unknown> = {}) => ({
  id,
  status: 'COMPLETED',
  startTime: at(start),
  endTime: at(start + DAY / 24),
  student: { id: studentId },
  notes: [] as any[],
  ...extra,
});
const note = (id: string, createdAt: number, extra: Record<string, unknown> = {}) => ({
  id,
  title: `t-${id}`,
  content: `c-${id}`,
  isDraft: false,
  createdAt: at(createdAt),
  ...extra,
});

test('first session with a student has no previous and number 1', () => {
  const next = sess('n', 'a', T, { status: 'CONFIRMED' });
  assert.deepEqual(prepFor([next, sess('x', 'b', T - DAY)], next), { sessionNumber: 1, previous: null, lastNote: null });
});

test('counts earlier completed sessions and picks the most recent as previous', () => {
  const next = sess('n', 'a', T, { status: 'CONFIRMED' });
  const list = [
    next,
    sess('p1', 'a', T - 14 * DAY, { counselorFeedback: { rating: 5 } }),
    sess('p2', 'a', T - 7 * DAY, { counselorFeedback: { rating: 4 } }),
    sess('c', 'a', T - 2 * DAY, { status: 'CANCELLED_BY_STUDENT' }),
    // Neither a no-show nor a session whose status was never set counts.
    sess('ns', 'a', T - 3 * DAY, { status: 'NO_SHOW' }),
    sess('unset', 'a', T - 1 * DAY, { status: 'CONFIRMED' }),
    sess('later', 'a', T + 7 * DAY, { status: 'CONFIRMED' }),
  ];
  const prep = prepFor(list, next)!;
  assert.equal(prep.sessionNumber, 3);
  assert.equal(prep.previous?.id, 'p2');
  assert.equal(prep.previous?.engagement, 4);
});

test('last note is the newest final note on an earlier session; drafts and deleted notes are skipped', () => {
  const next = sess('n', 'a', T, { status: 'CONFIRMED', notes: [note('own', T + 1)] });
  const list = [
    next,
    sess('p1', 'a', T - 14 * DAY, { notes: [note('old', T - 14 * DAY)] }),
    sess('p2', 'a', T - 7 * DAY, {
      notes: [note('draft', T - 6 * DAY, { isDraft: true }), note('gone', T - 6 * DAY, { deletedAt: at(T) }), note('final', T - 7 * DAY)],
    }),
    sess('other', 'b', T - DAY, { notes: [note('not-theirs', T - DAY)] }),
  ];
  const prep = prepFor(list, next)!;
  assert.equal(prep.lastNote?.id, 'final');
  assert.equal(prep.lastNote?.sessionId, 'p2');
});

test('missing engagement reads as null and a session without a student gives no prep', () => {
  const next = sess('n', 'a', T, { status: 'CONFIRMED' });
  assert.equal(prepFor([next, sess('p', 'a', T - DAY)], next)?.previous?.engagement, null);
  assert.equal(prepFor([], { ...next, student: null }), null);
});

test('only no-shows before: still a first session, but a note on a no-show is kept', () => {
  const next = sess('n', 'a', T, { status: 'CONFIRMED' });
  const prep = prepFor([next, sess('ns', 'a', T - DAY, { status: 'NO_SHOW', notes: [note('ns-note', T - DAY)] })], next)!;
  assert.equal(prep.sessionNumber, 1);
  assert.equal(prep.previous, null);
  assert.equal(prep.lastNote?.id, 'ns-note');
});
