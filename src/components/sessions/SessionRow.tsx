import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Video,
  FileText,
  Mail,
  Star,
  CheckCircle2,
  Ban,
  UserX,
  PencilLine,
  ChevronDown,
  MessageSquareText,
  Flag,
  ClipboardCheck,
} from 'lucide-react';
import { RowMenu } from './RowMenu';
import type { RowMenuItem } from './RowMenu';
import { dayKeyInZone, formatClock, formatSessionTime } from '../../utils/time';
import {
  EVALUABLE_STATUSES,
  STATUS_LABEL,
  allowedStatusChanges,
  canJoin,
  inJoinWindow,
  JOIN_OPENS_MS,
  meetingLinkOf,
  draftNotesOf,
  finalNotesOf,
  isCancelled,
  startOf,
  studentFeedbackOf,
} from '../../utils/sessionState';
import type { CounselorStatusChange, SessionBucket } from '../../utils/sessionState';

const BADGE_TONE: Record<string, string> = {
  PENDING: 'bg-amber-50 text-amber-800',
  CONFIRMED: 'bg-slate-100 text-slate-700',
  IN_PROGRESS: 'bg-indigo-50 text-indigo-700',
  COMPLETED: 'bg-emerald-50 text-emerald-700',
  NO_SHOW: 'bg-orange-50 text-orange-800',
};

const Stars = ({ rating }: { rating: number }) => (
  <span className="inline-flex items-center gap-0.5" role="img" aria-label={`Student rating: ${rating} out of 5`}>
    {[1, 2, 3, 4, 5].map((n) => (
      <Star
        key={n}
        aria-hidden="true"
        className={`w-3.5 h-3.5 ${n <= rating ? 'fill-amber-400 text-amber-400' : 'text-slate-300'}`}
      />
    ))}
  </span>
);

export interface SessionRowHandlers {
  onNote: (session: any) => void;
  onDraft: (session: any, note: any) => void;
  onEmail: (session: any) => void;
  onFeedback: (session: any) => void;
  onStatus: (session: any, status: CounselorStatusChange) => void;
  onFlag: (session: any) => void;
}

interface SessionRowProps extends SessionRowHandlers {
  session: any;
  nowMs: number;
  timeZone: string;
  bucket: SessionBucket;
  /** Opened from a link to this session: expanded, scrolled into view and outlined. */
  focused?: boolean;
}

const primaryBase =
  'min-h-11 px-3.5 shrink-0 inline-flex items-center justify-center gap-1.5 rounded-xl text-sm font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-1';

/**
 * One session as a compact row: time, student, status. At most one primary
 * action, chosen by state; everything else lives in the "..." menu.
 */
export function SessionRow({
  session,
  nowMs,
  timeZone,
  bucket,
  focused = false,
  onNote,
  onDraft,
  onEmail,
  onFeedback,
  onStatus,
  onFlag,
}: SessionRowProps) {
  const [expanded, setExpanded] = useState(focused);
  const rowRef = useRef<HTMLLIElement | null>(null);
  useEffect(() => {
    if (!focused) return;
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    rowRef.current?.scrollIntoView({ block: 'center', behavior: calm ? 'auto' : 'smooth' });
  }, [focused]);
  const name = `${session.student?.firstName || ''} ${session.student?.lastName || ''}`.trim() || 'Student';
  const cancelled = isCancelled(session);
  const changes = allowedStatusChanges(session, nowMs);
  const joinable = canJoin(session, nowMs);
  const finals = finalNotesOf(session);
  const drafts = draftNotesOf(session);
  const latestNote = finals[finals.length - 1];

  const statusNotSet = bucket === 'needsNotes' && session.status !== 'COMPLETED';
  const badgeLabel = statusNotSet ? 'Status not set' : STATUS_LABEL[session.status] || session.status;
  const badgeTone = statusNotSet
    ? 'bg-amber-50 text-amber-800'
    : cancelled
    ? 'bg-slate-100 text-slate-500'
    : BADGE_TONE[session.status] || 'bg-slate-100 text-slate-700';

  const feedbackSubmitted = Boolean(session.counselorFeedback);
  const canGiveFeedback =
    !feedbackSubmitted && EVALUABLE_STATUSES.includes(session.status) && nowMs >= startOf(session);

  // One primary action, by state.
  type Primary = { key: string; label: string; icon: React.ReactNode; run?: () => void; href?: string; tone: 'solid' | 'soft' };
  let primary: Primary | null = null;
  // A second visible button for a completed session that has no engagement
  // record yet: the "After session" sheet (engagement, risk concern).
  let afterSession: Primary | null = null;
  // On Needs notes the note is the point of the tab, so it is always a visible button, also
  // when the primary action is "Mark complete".
  let noteAction: Primary | null = null;
  const meetingLink = meetingLinkOf(session);
  // Inside the join window but the API has no room for it yet: say so rather
  // than showing a Join button that opens the video host's home page.
  const linkPending = !joinable && !meetingLink && bucket === 'upcoming' && inJoinWindow(session, nowMs);
  if (joinable && bucket === 'upcoming') {
    primary = {
      key: 'join',
      label: 'Join',
      icon: <Video className="w-4 h-4" aria-hidden="true" />,
      href: meetingLink ?? undefined,
      tone: 'solid',
    };
  } else if (bucket === 'needsNotes') {
    if (changes.includes('COMPLETED')) {
      primary = {
        key: 'complete',
        label: 'Mark complete',
        icon: <CheckCircle2 className="w-4 h-4" aria-hidden="true" />,
        run: () => onStatus(session, 'COMPLETED'),
        tone: 'soft',
      };
      noteAction = {
        key: 'note',
        label: drafts.length > 0 ? 'Finish note' : 'Write note',
        icon: <FileText className="w-4 h-4" aria-hidden="true" />,
        run: () => (drafts.length > 0 ? onDraft(session, drafts[drafts.length - 1]) : onNote(session)),
        tone: 'soft',
      };
    } else {
      primary = {
        key: 'note',
        label: drafts.length > 0 ? 'Finish note' : 'Write note',
        icon: <FileText className="w-4 h-4" aria-hidden="true" />,
        run: () => (drafts.length > 0 ? onDraft(session, drafts[drafts.length - 1]) : onNote(session)),
        tone: 'soft',
      };
    }
  }

  if (canGiveFeedback && session.status === 'COMPLETED' && (bucket === 'needsNotes' || bucket === 'past')) {
    afterSession = {
      key: 'after',
      label: 'After session',
      icon: <ClipboardCheck className="w-4 h-4" aria-hidden="true" />,
      run: () => onFeedback(session),
      tone: 'soft',
    };
  }

  const menu: RowMenuItem[] = [];
  if (!cancelled) {
    if (joinable && primary?.key !== 'join') {
      menu.push({
        key: 'join',
        label: 'Join meeting',
        icon: <Video className="w-4 h-4 text-slate-400" aria-hidden="true" />,
        href: meetingLink ?? undefined,
      });
    }
    if (primary?.key !== 'note' && !noteAction) {
      menu.push({
        key: 'note',
        label: finals.length > 0 || drafts.length > 0 ? 'Add another note' : 'Write note',
        icon: <FileText className="w-4 h-4 text-slate-400" aria-hidden="true" />,
        onSelect: () => onNote(session),
      });
    }
    menu.push({
      key: 'email',
      label: 'Email student',
      icon: <Mail className="w-4 h-4 text-slate-400" aria-hidden="true" />,
      onSelect: () => onEmail(session),
    });
    if (canGiveFeedback && !afterSession) {
      menu.push({
        key: 'feedback',
        label: 'After session: engagement and risk',
        icon: <Star className="w-4 h-4 text-slate-400" aria-hidden="true" />,
        onSelect: () => onFeedback(session),
      });
    }
    if (changes.includes('COMPLETED') && primary?.key !== 'complete') {
      menu.push({
        key: 'complete',
        label: 'Mark complete',
        icon: <CheckCircle2 className="w-4 h-4 text-slate-400" aria-hidden="true" />,
        onSelect: () => onStatus(session, 'COMPLETED'),
      });
    }
    if (changes.includes('NO_SHOW')) {
      menu.push({
        key: 'noshow',
        label: 'Mark no-show',
        icon: <UserX className="w-4 h-4 text-slate-400" aria-hidden="true" />,
        onSelect: () => onStatus(session, 'NO_SHOW'),
      });
    }
    menu.push({
      key: 'flag',
      label: 'Flag for urgent follow-up',
      icon: <Flag className="w-4 h-4 text-rose-500" aria-hidden="true" />,
      onSelect: () => onFlag(session),
      separated: true,
    });
    if (changes.includes('CANCELLED_BY_COUNSELOR')) {
      menu.push({
        key: 'cancel',
        label: 'Cancel session',
        icon: <Ban className="w-4 h-4" aria-hidden="true" />,
        onSelect: () => onStatus(session, 'CANCELLED_BY_COUNSELOR'),
        danger: true,
        separated: true,
      });
    }
  }

  // The student-cancel route stores "Cancelled by student" as the reason when none was given,
  // which only repeats the badge: show a reason only when it says something more.
  const reason =
    cancelled && session.cancellationReason && session.cancellationReason.trim().toLowerCase() !== badgeLabel.trim().toLowerCase()
      ? session.cancellationReason
      : null;

  const hint = (() => {
    if (bucket === 'needsNotes') {
      if (session.status === 'COMPLETED') return drafts.length > 0 ? 'Draft note saved' : 'No note yet';
      return drafts.length > 0 ? 'Draft note saved' : null;
    }
    if (reason) return reason;
    // Today's sessions say when the room opens, so the counselor knows when Join appears.
    if (
      bucket === 'upcoming' &&
      nowMs < startOf(session) - JOIN_OPENS_MS &&
      dayKeyInZone(session.startTime, timeZone) === dayKeyInZone(new Date(nowMs), timeZone)
    ) {
      return `Join opens at ${formatClock(new Date(startOf(session) - JOIN_OPENS_MS), timeZone)}`;
    }
    return null;
  })();

  const feedback = studentFeedbackOf(session);
  const detailId = `session-detail-${session.id}`;

  return (
    <li ref={rowRef} className={focused ? 'ring-2 ring-indigo-400 ring-inset rounded-xl' : undefined}>
      <div className="flex flex-wrap items-center gap-x-1 pl-4 pr-2 py-1.5">
        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          aria-expanded={expanded}
          aria-controls={detailId}
          className="flex-1 min-w-0 min-h-11 py-1 text-left rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 flex items-center gap-3"
        >
          <span className={`w-[4.75rem] whitespace-nowrap shrink-0 text-sm font-semibold tabular-nums ${cancelled ? 'text-slate-500 line-through' : 'text-slate-900'}`}>
            {formatClock(session.startTime, timeZone)}
          </span>
          <span className="min-w-0 flex-1">
            <span className={`block truncate text-sm font-medium ${cancelled ? 'text-slate-500' : 'text-slate-900'}`}>{name}</span>
            <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span className={`inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${badgeTone}`}>{badgeLabel}</span>
              {hint && <span className="text-xs text-slate-500 truncate max-w-full">{hint}</span>}
              {feedback && <Stars rating={feedback.rating} />}
            </span>
          </span>
          <ChevronDown
            className={`w-4 h-4 shrink-0 text-slate-400 transition-transform ${expanded ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        </button>
        {(primary || noteAction || afterSession || linkPending) && (
          <div className="order-last basis-full pl-[5rem] pb-2 flex flex-wrap items-center gap-2 sm:order-none sm:basis-auto sm:pl-0 sm:pb-0">
          {linkPending && <span className="min-h-11 inline-flex items-center text-sm font-medium text-amber-800">Link not ready yet</span>}
          {primary && (primary.href ? (
            <a
              href={primary.href}
              target="_blank"
              rel="noreferrer"
              className={`${primaryBase} bg-indigo-600 text-white hover:bg-indigo-700`}
            >
              {primary.icon}
              <span>{primary.label}</span>
              <span className="sr-only"> with {name}</span>
            </a>
          ) : (
            <button
              type="button"
              onClick={primary.run}
              className={`${primaryBase} bg-indigo-50 text-indigo-700 hover:bg-indigo-100`}
            >
              {primary.icon}
              <span>{primary.label}</span>
              <span className="sr-only"> for {name}</span>
            </button>
          ))}
          {noteAction && (
            <button
              type="button"
              onClick={noteAction.run}
              className={`${primaryBase} bg-indigo-50 text-indigo-700 hover:bg-indigo-100`}
            >
              {noteAction.icon}
              <span>{noteAction.label}</span>
              <span className="sr-only"> for {name}</span>
            </button>
          )}
          {afterSession && (
            <button
              type="button"
              onClick={afterSession.run}
              className={`${primaryBase} bg-indigo-50 text-indigo-700 hover:bg-indigo-100`}
            >
              {afterSession.icon}
              <span>{afterSession.label}</span>
              <span className="sr-only"> for {name}</span>
            </button>
          )}
          </div>
        )}
        <RowMenu label={`More actions for ${name}`} items={menu} />
      </div>

      {expanded && (
        <div id={detailId} className="px-4 pb-4 pt-1 space-y-3 text-sm text-slate-600">
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs">
            <dt className="text-slate-500">When</dt>
            <dd className="text-slate-800">{formatSessionTime(session.startTime, timeZone, { utc: true })}</dd>
            {reason && (
              <>
                <dt className="text-slate-500">Reason</dt>
                <dd className="text-slate-800 break-words">{reason}</dd>
              </>
            )}
          </dl>

          {feedback && (
            <div className="rounded-xl border border-slate-200 p-3 text-xs">
              <p className="font-semibold text-slate-700 flex items-center gap-2">
                <MessageSquareText className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                <span>Student feedback</span>
                <Stars rating={feedback.rating} />
              </p>
              {/* Rendered as text, never as HTML: students type this. */}
              <p className="mt-1 whitespace-pre-wrap break-words text-slate-700">
                {feedback.comments || 'No comment left.'}
              </p>
            </div>
          )}

          {latestNote && (
            <div className="rounded-xl bg-slate-50 p-3 text-xs">
              <p className="font-semibold text-slate-700 flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                Latest note{finals.length > 1 ? ` (${finals.length})` : ''}
              </p>
              <p className="mt-1 line-clamp-3 break-words text-slate-700">{latestNote.content}</p>
            </div>
          )}

          {drafts.length > 0 && (
            <div className="rounded-xl border border-dashed border-slate-300 p-3 text-xs space-y-1">
              <p className="font-semibold text-slate-700 flex items-center gap-1.5">
                <PencilLine className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                Draft notes ({drafts.length})
              </p>
              {drafts.map((note: any) => (
                <div key={note.id} className="flex items-center justify-between gap-2">
                  <span className="truncate min-w-0">{note.title || 'Untitled draft'}</span>
                  <button
                    type="button"
                    onClick={() => onDraft(session, note)}
                    className="min-h-11 px-3 shrink-0 text-indigo-700 font-semibold hover:underline"
                  >
                    Continue
                  </button>
                </div>
              ))}
            </div>
          )}

          {!latestNote && drafts.length === 0 && !cancelled && (
            <p className="text-xs text-slate-500">No notes for this session yet.</p>
          )}

          {session.student?.id && (
            <Link
              to={`/students?student=${encodeURIComponent(session.student.id)}`}
              className="min-h-11 inline-flex items-center text-xs font-semibold text-indigo-700 hover:underline"
            >
              All notes and sessions with {session.student?.firstName || 'this student'}
            </Link>
          )}
        </div>
      )}
    </li>
  );
}
