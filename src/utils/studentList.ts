import { isCancelled, startOf, type SessionLike } from './sessionState.ts';

interface StudentRef {
  id: string;
  firstName?: string;
  lastName?: string;
  email?: string;
}

type SessionWithStudent = SessionLike & { student?: StudentRef | null };

/**
 * The students a counselor works with, for the Students page.
 *  - A student whose only sessions were cancelled (or expired) is left out.
 *  - Order: the student with the most recent session that has started comes
 *    first; students with only upcoming sessions follow, soonest first.
 */
export const orderStudents = (sessions: SessionWithStudent[], nowMs: number): StudentRef[] => {
  const byId = new Map<string, { student: StudentRef; lastStarted: number; nextUpcoming: number }>();
  for (const s of sessions) {
    if (!s.student?.id || isCancelled(s)) continue;
    const entry = byId.get(s.student.id) || { student: s.student, lastStarted: -Infinity, nextUpcoming: Infinity };
    const start = startOf(s);
    if (start <= nowMs) entry.lastStarted = Math.max(entry.lastStarted, start);
    else entry.nextUpcoming = Math.min(entry.nextUpcoming, start);
    byId.set(s.student.id, entry);
  }
  return [...byId.values()]
    .sort((a, b) => {
      const aStarted = a.lastStarted > -Infinity;
      const bStarted = b.lastStarted > -Infinity;
      if (aStarted !== bStarted) return aStarted ? -1 : 1;
      return aStarted ? b.lastStarted - a.lastStarted : a.nextUpcoming - b.nextUpcoming;
    })
    .map((e) => e.student);
};

/** Sessions that count toward a student's history: everything but cancelled/expired. */
export const countedSessions = <T extends { status: string }>(sessions: T[] | undefined): T[] =>
  (sessions || []).filter((s) => !isCancelled(s));
