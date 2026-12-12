import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_SERVER_SKEW_MS, onServerClockChange, serverNow, serverOffsetFrom, serverOffsetMs, syncServerClock } from '../src/lib/serverClock.ts';

const DEVICE = Date.parse('2026-12-12T10:00:00.000Z');
const body = (serverTime: unknown) => ({ success: true, data: [], meta: { serverTime } });

test('offset is server time minus device time', () => {
  assert.equal(serverOffsetFrom(body('2026-12-12T10:07:30.000Z'), DEVICE), 7.5 * 60_000);
  assert.equal(serverOffsetFrom(body('2026-12-12T09:00:00.000Z'), DEVICE), -60 * 60_000);
  assert.equal(serverOffsetFrom(body('2026-12-12T10:00:00.000Z'), DEVICE), 0);
});

test('missing or invalid meta falls back to 0 (the device clock)', () => {
  for (const b of [
    { success: true, data: [] }, // older backend
    { success: true, data: [], meta: {} },
    { success: true, data: [], meta: null },
    body(null),
    body(1765533600000), // a number, not ISO
    body('not a date'),
    body(''),
    null,
    undefined,
    'text',
  ]) {
    assert.equal(serverOffsetFrom(b, DEVICE), 0, JSON.stringify(b));
  }
});

test('an offset over 24 h either way is not trusted', () => {
  assert.equal(serverOffsetFrom(body(new Date(DEVICE + MAX_SERVER_SKEW_MS).toISOString()), DEVICE), MAX_SERVER_SKEW_MS);
  assert.equal(serverOffsetFrom(body(new Date(DEVICE + MAX_SERVER_SKEW_MS + 1).toISOString()), DEVICE), 0);
  assert.equal(serverOffsetFrom(body(new Date(DEVICE - MAX_SERVER_SKEW_MS - 1).toISOString()), DEVICE), 0);
  assert.equal(serverOffsetFrom(body('2031-01-01T00:00:00.000Z'), DEVICE), 0);
});

test('sync stores the offset, serverNow applies it, listeners hear changes only', () => {
  let calls = 0;
  const off = onServerClockChange(() => calls++);
  try {
    const now = Date.now();
    syncServerClock(body(new Date(now + 5 * 60_000).toISOString()), now);
    assert.equal(serverOffsetMs(), 5 * 60_000);
    assert.ok(Math.abs(serverNow() - (Date.now() + 5 * 60_000)) < 1000);
    assert.equal(calls, 1);
    syncServerClock(body(new Date(now + 5 * 60_000).toISOString()), now); // same offset: no notification
    assert.equal(calls, 1);
    syncServerClock({ success: true, data: [] }, now); // older backend: back to the device clock
    assert.equal(serverOffsetMs(), 0);
    assert.equal(calls, 2);
  } finally {
    off();
  }
  syncServerClock(body(new Date(Date.now() + 60_000).toISOString()));
  assert.equal(calls, 2); // unsubscribed
  syncServerClock(null);
});
