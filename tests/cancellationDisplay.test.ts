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
