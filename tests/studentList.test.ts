import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countedSessions, orderStudents } from '../src/utils/studentList.ts';

const NOW = Date.parse('2026-12-01T12:00:00Z');
const stu = (id: string) => ({ id, firstName: id, lastName: '', email: `${id}@x` });
const sess = (id: string, studentId: string, iso: string, status = 'COMPLETED') => ({
  id,
  status,
  startTime: iso,
  student: stu(studentId),
});

test('most recent started session first, not alphabetical', () => {
  const list = orderStudents(
    [
      sess('1', 'alice', '2026-11-23T14:00:00Z'),
      sess('2', 'bob', '2026-11-30T14:00:00Z'),
      sess('3', 'carol', '2026-11-27T14:00:00Z'),
    ],
    NOW
  );
  assert.deepEqual(list.map((s) => s.id), ['bob', 'carol', 'alice']);
});

test('students with only cancelled sessions are excluded', () => {
  const list = orderStudents(
    [
      sess('1', 'alice', '2026-11-23T14:00:00Z'),
      sess('2', 'dave', '2026-11-30T14:00:00Z', 'CANCELLED_BY_STUDENT'),
      sess('3', 'dave', '2026-12-02T14:00:00Z', 'CANCELLED_BY_COUNSELOR'),
      sess('4', 'erin', '2026-11-20T14:00:00Z', 'EXPIRED'),
    ],
    NOW
  );
  assert.deepEqual(list.map((s) => s.id), ['alice']);
});

test('a cancelled recent session does not move a student up', () => {
  const list = orderStudents(
    [
      sess('1', 'alice', '2026-11-23T14:00:00Z'),
      sess('2', 'bob', '2026-11-20T14:00:00Z'),
      sess('3', 'bob', '2026-11-30T14:00:00Z', 'CANCELLED_BY_STUDENT'),
    ],
    NOW
  );
  assert.deepEqual(list.map((s) => s.id), ['alice', 'bob']);
});

test('students with only upcoming sessions come after, soonest first', () => {
  const list = orderStudents(
    [
      sess('1', 'alice', '2026-11-23T14:00:00Z'),
      sess('2', 'fay', '2026-12-05T14:00:00Z', 'CONFIRMED'),
      sess('3', 'gus', '2026-12-03T14:00:00Z', 'PENDING'),
    ],
    NOW
  );
  assert.deepEqual(list.map((s) => s.id), ['alice', 'gus', 'fay']);
});

test('counts leave out cancelled and expired sessions', () => {
  assert.equal(
    countedSessions([{ status: 'COMPLETED' }, { status: 'CANCELLED_BY_STUDENT' }, { status: 'EXPIRED' }, { status: 'CONFIRMED' }]).length,
    2
  );
});
