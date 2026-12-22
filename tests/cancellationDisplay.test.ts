import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cancellationDisplay } from '../src/utils/sessionState.ts';

// Default reasons as wellmindly-backend main stores them when nobody typed one.
test('a default reason that repeats the badge is not shown again', () => {
  assert.deepEqual(cancellationDisplay({ status: 'CANCELLED_BY_STUDENT', cancellationReason: 'Cancelled by student' }), { badge: 'Cancelled by student', reason: null });
  assert.deepEqual(cancellationDisplay({ status: 'CANCELLED_BY_COUNSELOR', cancellationReason: 'Cancelled by counselor' }), { badge: 'Cancelled by you', reason: null });
  assert.deepEqual(cancellationDisplay({ status: 'CANCELLED_BY_COUNSELOR', cancellationReason: '  cancelled  by YOU ' }), { badge: 'Cancelled by you', reason: null });
});

test('admin and deleted-account defaults: the badge says who cancelled, the reason is not repeated', () => {
  assert.deepEqual(
    cancellationDisplay({ status: 'CANCELLED_BY_COUNSELOR', cancellationReason: 'Cancelled by Administrator from Master Calendar' }),
    { badge: 'Cancelled by WellMindly', reason: null }
  );
  assert.deepEqual(cancellationDisplay({ status: 'CANCELLED_BY_COUNSELOR', cancellationReason: 'Counselor account deleted' }), { badge: 'Cancelled: account deleted', reason: null });
});

test('the admin console default (master calendar, no reason typed) reads as Cancelled by WellMindly', () => {
  assert.deepEqual(
    cancellationDisplay({ status: 'CANCELLED_BY_COUNSELOR', cancellationReason: 'Cancelled by Clinical Administrator' }),
    { badge: 'Cancelled by WellMindly', reason: null }
  );
  assert.deepEqual(
    cancellationDisplay({ status: 'CANCELLED_BY_COUNSELOR', cancellationReason: '  cancelled by  clinical administrator ' }),
    { badge: 'Cancelled by WellMindly', reason: null }
  );
  // Only for its own status: on a student cancellation it is shown as written.
  assert.deepEqual(
    cancellationDisplay({ status: 'CANCELLED_BY_STUDENT', cancellationReason: 'Cancelled by Clinical Administrator' }),
    { badge: 'Cancelled by student', reason: 'Cancelled by Clinical Administrator' }
  );
});

test('a typed reason is shown; a default only counts for its own status', () => {
  assert.deepEqual(cancellationDisplay({ status: 'CANCELLED_BY_STUDENT', cancellationReason: 'Exam clash' }), { badge: 'Cancelled by student', reason: 'Exam clash' });
  assert.deepEqual(cancellationDisplay({ status: 'CANCELLED_BY_COUNSELOR', cancellationReason: 'Unwell today' }), { badge: 'Cancelled by you', reason: 'Unwell today' });
  // A student-cancelled session whose reason happens to read "Cancelled by counselor" keeps it.
  assert.deepEqual(cancellationDisplay({ status: 'CANCELLED_BY_STUDENT', cancellationReason: 'Cancelled by counselor' }), { badge: 'Cancelled by student', reason: 'Cancelled by counselor' });
});

test('no reason, or not cancelled: no reason line and the plain badge', () => {
  assert.deepEqual(cancellationDisplay({ status: 'CANCELLED_BY_COUNSELOR', cancellationReason: null }), { badge: 'Cancelled by you', reason: null });
  assert.deepEqual(cancellationDisplay({ status: 'CANCELLED_BY_COUNSELOR', cancellationReason: '   ' }), { badge: 'Cancelled by you', reason: null });
  assert.deepEqual(cancellationDisplay({ status: 'COMPLETED', cancellationReason: 'Cancelled by counselor' }), { badge: 'Completed', reason: null });
});

// B-103: sessions cancelled since 2026-12-23 carry cancelledBy (wellmindly-backend #116).
test('cancelledBy sets the badge: an admin cancel with a typed reason reads Cancelled by WellMindly', () => {
  assert.deepEqual(
    cancellationDisplay({ status: 'CANCELLED_BY_COUNSELOR', cancellationReason: 'Counselor unavailable this week', cancelledBy: 'ADMIN' }),
    { badge: 'Cancelled by WellMindly', reason: 'Counselor unavailable this week' }
  );
  assert.deepEqual(
    cancellationDisplay({ status: 'CANCELLED_BY_COUNSELOR', cancellationReason: 'Cancelled by Clinical Administrator', cancelledBy: 'ADMIN' }),
    { badge: 'Cancelled by WellMindly', reason: null }
  );
  assert.deepEqual(cancellationDisplay({ status: 'CANCELLED_BY_COUNSELOR', cancellationReason: null, cancelledBy: 'ADMIN' }), { badge: 'Cancelled by WellMindly', reason: null });
});

test('cancelledBy SYSTEM, COUNSELOR and STUDENT', () => {
  assert.deepEqual(
    cancellationDisplay({ status: 'CANCELLED_BY_COUNSELOR', cancellationReason: 'Counselor account deleted', cancelledBy: 'SYSTEM' }),
    { badge: 'Cancelled: account deleted', reason: null }
  );
  assert.deepEqual(cancellationDisplay({ status: 'CANCELLED_BY_COUNSELOR', cancellationReason: 'Cancelled by counselor', cancelledBy: 'COUNSELOR' }), { badge: 'Cancelled by you', reason: null });
  assert.deepEqual(cancellationDisplay({ status: 'CANCELLED_BY_COUNSELOR', cancellationReason: 'Unwell', cancelledBy: 'COUNSELOR' }), { badge: 'Cancelled by you', reason: 'Unwell' });
  assert.deepEqual(cancellationDisplay({ status: 'CANCELLED_BY_STUDENT', cancellationReason: 'Exam clash', cancelledBy: 'STUDENT' }), { badge: 'Cancelled by student', reason: 'Exam clash' });
});

test('cancelledBy wins over reason matching; a reason that names someone else is shown, not used', () => {
  // A counselor who types "Cancelled by Clinical Administrator" did not make it an admin cancel.
  assert.deepEqual(
    cancellationDisplay({ status: 'CANCELLED_BY_COUNSELOR', cancellationReason: 'Cancelled by Clinical Administrator', cancelledBy: 'COUNSELOR' }),
    { badge: 'Cancelled by you', reason: 'Cancelled by Clinical Administrator' }
  );
});

test('null, missing or unknown cancelledBy falls back to reason matching; not cancelled ignores it', () => {
  const old = { status: 'CANCELLED_BY_COUNSELOR', cancellationReason: 'Cancelled by Administrator from Master Calendar' };
  const expected = { badge: 'Cancelled by WellMindly', reason: null };
  assert.deepEqual(cancellationDisplay(old), expected);
  assert.deepEqual(cancellationDisplay({ ...old, cancelledBy: null }), expected);
  assert.deepEqual(cancellationDisplay({ ...old, cancelledBy: 'UNIVERSITY' }), expected);
  assert.deepEqual(cancellationDisplay({ status: 'CANCELLED_BY_COUNSELOR', cancellationReason: 'Room booked', cancelledBy: null }), { badge: 'Cancelled by you', reason: 'Room booked' });
  assert.deepEqual(cancellationDisplay({ status: 'COMPLETED', cancellationReason: null, cancelledBy: 'ADMIN' }), { badge: 'Completed', reason: null });
});
