/**
 * What state a counselor session is in, and what the counselor can do about it.
 * Shared by the Sessions hub and the dashboard so the two never disagree about
 * which sessions are live, ended or waiting for a note.
 */

// The room opens 10 minutes before the start and stays open until 30 minutes
// after the end. Same window the student portal uses.
export const JOIN_OPENS_MS = 10 * 60 * 1000;
export const JOIN_CLOSES_MS = 30 * 60 * 1000;

export const LIVE_STATUSES = ['PENDING', 'CONFIRMED', 'IN_PROGRESS'];
export const CANCELLED_STATUSES = ['CANCELLED_BY_STUDENT', 'CANCELLED_BY_COUNSELOR', 'EXPIRED'];
// Statuses for which a session took place (or was due to) and a counselor
// evaluation makes sense. Cancelled/expired bookings never happened.
export const EVALUABLE_STATUSES = ['CONFIRMED', 'IN_PROGRESS', 'COMPLETED', 'NO_SHOW'];

export interface SessionNoteLike {
  id: string;
  isDraft?: boolean;
  deletedAt?: string | null;
  createdAt: string;
  title?: string;
  content?: string;
}

export interface SessionLike {
  id: string;
  status: string;
  startTime: string;
  endTime?: string | null;
  meetingLink?: string | null;
  notes?: SessionNoteLike[];
}

export const startOf = (s: Pick<SessionLike, 'startTime'>) => new Date(s.startTime).getTime();

export const endOf = (s: Pick<SessionLike, 'startTime' | 'endTime'>) =>
  s.endTime ? new Date(s.endTime).getTime() : startOf(s) + 60 * 60 * 1000;

export const isCancelled = (s: Pick<SessionLike, 'status'>) => CANCELLED_STATUSES.includes(s.status);

export const liveNotes = (s: Pick<SessionLike, 'notes'>) =>
  [...(s.notes || [])]
    .filter((n) => !n.deletedAt)
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

export const finalNotesOf = (s: Pick<SessionLike, 'notes'>) => liveNotes(s).filter((n) => !n.isDraft);
export const draftNotesOf = (s: Pick<SessionLike, 'notes'>) => liveNotes(s).filter((n) => n.isDraft);

export type SessionBucket = 'upcoming' | 'needsNotes' | 'past' | 'cancelled';

/**
 * - cancelled:  cancelled by either side, or expired unconfirmed.
 * - upcoming:   still going to happen (or happening now).
 * - needsNotes: the end time has passed and either the status was never set
 *               (still CONFIRMED / IN_PROGRESS) or it is completed with no final note.
 * - past:       everything else that has happened.
 */
export const bucketOf = (s: SessionLike, nowMs: number): SessionBucket => {
  if (isCancelled(s)) return 'cancelled';
  const ended = nowMs >= endOf(s);
  if (!ended) return LIVE_STATUSES.includes(s.status) ? 'upcoming' : 'past';
  if (s.status === 'CONFIRMED' || s.status === 'IN_PROGRESS') return 'needsNotes';
  if (s.status === 'COMPLETED' && finalNotesOf(s).length === 0) return 'needsNotes';
  return 'past';
};

/** True while the Join link is worth showing (live status, link present, inside the window). */
export const canJoin = (s: SessionLike, nowMs: number): boolean =>
  Boolean(s.meetingLink) &&
  LIVE_STATUSES.includes(s.status) &&
  nowMs >= startOf(s) - JOIN_OPENS_MS &&
  nowMs <= endOf(s) + JOIN_CLOSES_MS;

/* Status changes a counselor may make, mirroring PATCH /me/sessions/:id/status:
     CONFIRMED | IN_PROGRESS -> COMPLETED  (after the start time)
     CONFIRMED               -> NO_SHOW    (after the start time)
     PENDING | CONFIRMED     -> CANCELLED_BY_COUNSELOR (before the end time)
   Offering only these keeps the buttons from promising something the API will
   refuse with a 409. */
export type CounselorStatusChange = 'COMPLETED' | 'NO_SHOW' | 'CANCELLED_BY_COUNSELOR';

export const allowedStatusChanges = (s: SessionLike, nowMs: number): CounselorStatusChange[] => {
  const started = nowMs >= startOf(s);
  const ended = nowMs >= endOf(s);
  const out: CounselorStatusChange[] = [];
  if (started && ['CONFIRMED', 'IN_PROGRESS'].includes(s.status)) out.push('COMPLETED');
  if (started && s.status === 'CONFIRMED') out.push('NO_SHOW');
  if (!ended && ['PENDING', 'CONFIRMED'].includes(s.status)) out.push('CANCELLED_BY_COUNSELOR');
  return out;
};

/** The student's feedback for a session, or null if none (or it was deleted). */
export const studentFeedbackOf = (session: { studentFeedback?: any } | null | undefined): { rating: number; comments: string } | null => {
  const f = session?.studentFeedback;
  if (!f || f.deletedAt || !Number.isInteger(f.rating)) return null;
  return { rating: f.rating, comments: typeof f.comments === 'string' ? f.comments.trim() : '' };
};
