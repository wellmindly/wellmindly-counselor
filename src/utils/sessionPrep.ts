import { finalNotesOf, isCancelled, startOf, type SessionLike, type SessionNoteLike } from './sessionState.ts';

/**
 * What a counselor wants to know just before a session, built only from the
 * counselor's own sessions list (GET /counselors/me/sessions): no extra request
 * and nothing the portal does not already show elsewhere.
 */

type PrepSession = SessionLike & {
  student?: { id?: string } | null;
  counselorFeedback?: { rating?: number | null } | null;
};

export interface SessionPrep {
  /** 1 for a first session; counts this one and every earlier COMPLETED session. */
  sessionNumber: number;
  /** The most recent earlier COMPLETED session with this student. */
  previous: { id: string; startTime: string; engagement: number | null } | null;
  /** The latest final (not draft) note on any earlier, not cancelled, session with this student. */
  lastNote: (SessionNoteLike & { sessionId: string }) | null;
}

export const ENGAGEMENT_WORDS: Record<number, string> = {
  5: 'Excellent',
  4: 'Good',
  3: 'Moderate',
  2: 'Low',
  1: 'Flagged for follow-up',
};

export const prepFor = (sessions: PrepSession[], target: PrepSession): SessionPrep | null => {
  const studentId = target.student?.id;
  if (!studentId) return null;
  const targetStart = startOf(target);
  const earlier = sessions
    .filter((s) => s.id !== target.id && s.student?.id === studentId && !isCancelled(s) && startOf(s) < targetStart)
    .sort((a, b) => startOf(b) - startOf(a));
  // Only sessions that took place count toward "Session N" and "last seen":
  // a no-show or a session whose status was never set did not happen yet.
  const held = earlier.filter((s) => s.status === 'COMPLETED');

  const prev = held[0];
  const rating = prev?.counselorFeedback?.rating;

  let lastNote: SessionPrep['lastNote'] = null;
  for (const s of earlier) {
    for (const n of finalNotesOf(s)) {
      if (!lastNote || new Date(n.createdAt).getTime() > new Date(lastNote.createdAt).getTime()) {
        lastNote = { ...n, sessionId: s.id };
      }
    }
  }

  return {
    sessionNumber: held.length + 1,
    previous: prev
      ? { id: prev.id, startTime: prev.startTime, engagement: Number.isInteger(rating) ? (rating as number) : null }
      : null,
    lastNote,
  };
};
