import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFlagRiskResponse } from '../src/utils/riskFlag.ts';
import { bucketOf, allowedStatusChanges, canJoin } from '../src/utils/sessionState.ts';

test('a new flag that was emailed counts as alerted', () => {
  assert.deepEqual(readFlagRiskResponse({ success: true, data: { alreadyFlagged: false, emailed: true } }), {
    alerted: true,
    emailUnconfirmed: false,
  });
});

test('a new flag whose email is unconfirmed is alerted but says so', () => {
  assert.deepEqual(readFlagRiskResponse({ success: true, data: { alreadyFlagged: false, emailed: false } }), {
    alerted: true,
    emailUnconfirmed: true,
  });
});

test('alreadyFlagged (auto flag from a 1-star rating) counts as alerted', () => {
  assert.deepEqual(readFlagRiskResponse({ success: true, data: { alreadyFlagged: true } }), {
    alerted: true,
    emailUnconfirmed: false,
  });
});

test('missing, failed or malformed responses never count as alerted', () => {
  for (const body of [undefined, null, {}, { success: false }, { success: true }, { success: true, data: {} }, 'ok']) {
    assert.equal(readFlagRiskResponse(body).alerted, false);
  }
});

const HOUR = 3600_000;
const now = Date.parse('2026-12-01T12:00:00Z');
const session = (status: string, startOffsetH: number, notes: any[] = []) => ({
  id: 's',
  status,
  startTime: new Date(now + startOffsetH * HOUR).toISOString(),
  endTime: new Date(now + (startOffsetH + 1) * HOUR).toISOString(),
  meetingLink: 'https://meet.example/x',
  notes,
});

test('session buckets', () => {
  assert.equal(bucketOf(session('CONFIRMED', 2), now), 'upcoming');
  assert.equal(bucketOf(session('CONFIRMED', -3), now), 'needsNotes');
  assert.equal(bucketOf(session('COMPLETED', -3), now), 'needsNotes');
  assert.equal(bucketOf(session('COMPLETED', -3, [{ id: 'n', createdAt: '2026-12-01T00:00:00Z', isDraft: false }]), now), 'past');
  assert.equal(bucketOf(session('COMPLETED', -3, [{ id: 'n', createdAt: '2026-12-01T00:00:00Z', isDraft: true }]), now), 'needsNotes');
  assert.equal(bucketOf(session('NO_SHOW', -3), now), 'past');
  assert.equal(bucketOf(session('CANCELLED_BY_STUDENT', 2), now), 'cancelled');
});

test('join window and allowed status changes', () => {
  assert.equal(canJoin(session('CONFIRMED', 5 / 60), now), true);
  assert.equal(canJoin(session('CONFIRMED', 2), now), false);
  assert.equal(canJoin(session('CANCELLED_BY_COUNSELOR', 0), now), false);
  assert.deepEqual(allowedStatusChanges(session('CONFIRMED', 2), now), ['CANCELLED_BY_COUNSELOR']);
  assert.deepEqual(allowedStatusChanges(session('CONFIRMED', -3), now), ['COMPLETED', 'NO_SHOW']);
});
