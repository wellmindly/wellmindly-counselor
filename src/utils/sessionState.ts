/**
 * What state a counselor session is in, and what the counselor can do about it.
 * Shared by the Sessions hub and the dashboard so the two never disagree about
 * which sessions are live, ended or waiting for a note.
 */

// The room opens 10 minutes before the start and stays open until 30 minutes
// after the end. Same window the student portal uses.
export const JOIN_OPENS_MS = 10 * 60 * 1000;
export const JOIN_CLOSES_MS = 30 * 60 * 1000;

/** How each API status reads to the counselor. */
export const STATUS_LABEL: Record<string, string> = {
  PENDING: 'Pending',
  CONFIRMED: 'Confirmed',
  IN_PROGRESS: 'In progress',
  COMPLETED: 'Completed',
  NO_SHOW: 'No-show',
  CANCELLED_BY_STUDENT: 'Cancelled by student',
  CANCELLED_BY_COUNSELOR: 'Cancelled by you',
  EXPIRED: 'Expired',
};

/**
 * Reasons the backend stores when nobody typed one (wellmindly-backend main), per status, and the
 * badge each one stands for. Such a reason only repeats the badge, so it is not shown as well.
 *  - routes/v1/students.ts (student cancels): "Cancelled by student"
 *  - routes/v1/counselors.ts (counselor cancels): "Cancelled by counselor"
 *  - routes/v1/admin.ts (master calendar): "Cancelled by Administrator from Master Calendar"
 *  - wellmindly-admin src/main.js cancelSessionAdmin (master calendar, no reason typed): the console
 *    always sends "Cancelled by Clinical Administrator", so the backend default above is never
 *    stored from the console. A reason the admin types is shown as typed (backlog B-103).
 *  - routes/auth.ts anonymiseCounselor (account deleted): "Counselor account deleted"
 * The admin and deleted-account cases are stored as CANCELLED_BY_COUNSELOR, so for them the
 * badge says who really cancelled instead of "Cancelled by you". Sessions cancelled since
 * 2026-12-23 carry `cancelledBy` (below), which wins; these reasons are the fallback for older rows.
 */
const DEFAULT_CANCEL_REASONS: Record<string, Record<string, string>> = {
  CANCELLED_BY_STUDENT: { 'cancelled by student': 'Cancelled by student' },
  CANCELLED_BY_COUNSELOR: {
    'cancelled by counselor': 'Cancelled by you',
    'cancelled by you': 'Cancelled by you',
    'cancelled by administrator from master calendar': 'Cancelled by WellMindly',
    'cancelled by clinical administrator': 'Cancelled by WellMindly',
    'counselor account deleted': 'Cancelled: account deleted',
  },
};

/**
 * Who cancelled, as the backend records it (`CounselorSession.cancelledBy`, wellmindly-backend
 * src/lib/sessionCancel.ts, B-103), and the badge for each. Null on sessions cancelled before
 * 2026-12-23; those fall back to the reason matching above.
 */
export const CANCELLED_BY_LABEL: Record<string, string> = {
  STUDENT: 'Cancelled by student',
  COUNSELOR: 'Cancelled by you',
  ADMIN: 'Cancelled by WellMindly',
  SYSTEM: 'Cancelled: account deleted',
};

/**
 * The badge and the reason line for a session. The reason is null when there is none, when the
 * session is not cancelled, or when it is a default that the badge already says. With
 * `cancelledBy` the badge comes from it, so an admin's typed reason still reads "Cancelled by
 * WellMindly" and the typed reason is shown under it.
 */
export function cancellationDisplay(s: { status: string; cancellationReason?: string | null; cancelledBy?: string | null }): { badge: string; reason: string | null } {
  const cancelled = CANCELLED_STATUSES.includes(s.status);
  const byLabel = cancelled && typeof s.cancelledBy === 'string' ? CANCELLED_BY_LABEL[s.cancelledBy] : undefined;
  const raw = typeof s.cancellationReason === 'string' ? s.cancellationReason.trim() : '';
  if (byLabel) {
    if (!raw) return { badge: byLabel, reason: null };
    const norm = raw.replace(/\s+/g, ' ').toLowerCase();
    // A default reason (for any status) that says the same as the badge is not repeated.
    const repeats = norm === byLabel.toLowerCase() || Object.values(DEFAULT_CANCEL_REASONS).some((m) => m[norm] === byLabel);
    return { badge: byLabel, reason: repeats ? null : raw };
  }
  const badge = STATUS_LABEL[s.status] || s.status;
  if (!cancelled || !raw) return { badge, reason: null };
  const norm = raw.replace(/\s+/g, ' ').toLowerCase();
  const fromDefault = DEFAULT_CANCEL_REASONS[s.status]?.[norm];
  if (fromDefault) return { badge: fromDefault, reason: null };
  if (norm === badge.toLowerCase()) return { badge, reason: null };
  return { badge, reason: raw };
}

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

/**
 * The meeting link if it is one a person can actually join, otherwise null.
 * An absent link, or one that only names the video host with no room (the API
 * used to send "https://meet.jit.si/" for a session without a room), would open
 * the host's home page, so both read as "no link yet".
 */
export const meetingLinkOf = (s: Pick<SessionLike, 'meetingLink'>): string | null => {
  const raw = typeof s.meetingLink === 'string' ? s.meetingLink.trim() : '';
  if (!raw) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
    if (url.pathname.replace(/\//g, '') === '') return null;
  } catch {
    return null;
  }
  return raw;
};

/** True while the join window is open for a session that is still going to happen. */
export const inJoinWindow = (s: SessionLike, nowMs: number): boolean =>
  LIVE_STATUSES.includes(s.status) && nowMs >= startOf(s) - JOIN_OPENS_MS && nowMs <= endOf(s) + JOIN_CLOSES_MS;

/** True while the Join link is worth showing (live status, link present, inside the window). */
export const canJoin = (s: SessionLike, nowMs: number): boolean => meetingLinkOf(s) !== null && inJoinWindow(s, nowMs);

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
