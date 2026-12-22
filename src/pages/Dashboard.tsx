import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Video, ArrowRight, AlertCircle, Star, FileText } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { api, apiErrorMessage, describeError } from '../api';
import {
  resolveTimeZone,
  describeTimeZone,
  formatClock,
  dayKeyInZone,
  describeSessionTiming,
  formatDayAndClock,
  formatRelativeDay,
} from '../utils/time';
import { TimeZonePrompt } from '../components/TimeZonePrompt';
import { hasNoHours } from '../utils/weeklyHours';
import { usePageTitle } from '../lib/usePageTitle';
import { useNow } from '../lib/useNow';
import { syncServerClock } from '../lib/serverClock';
import { ENGAGEMENT_WORDS, prepFor } from '../utils/sessionPrep';
import { STATUS_LABEL, bucketOf, cancellationDisplay, canJoin, endOf, inJoinWindow, isCancelled, meetingLinkOf, startOf, JOIN_OPENS_MS } from '../utils/sessionState';

const greetingFor = (nowMs: number, tz: string, firstName?: string) => {
  const hour = Number(
    new Date(nowMs).toLocaleTimeString('en-GB', { timeZone: tz, hour: '2-digit', hour12: false }).slice(0, 2)
  );
  const part = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  // The name is missing when the profile has not loaded; a bare comma looked broken.
  return firstName ? `${part}, ${firstName}` : part;
};

const studentName = (s: any) => `${s.student?.firstName || ''} ${s.student?.lastName || ''}`.trim() || 'Student';

const card = 'bg-white rounded-2xl border border-slate-200';

// Same words as the Sessions page badge, so "Ended" never hides a missing status or note.
const endedLabel = (s: any, nowMs: number) => {
  if (bucketOf(s, nowMs) === 'needsNotes') return s.status === 'COMPLETED' ? 'No note yet' : 'Status not set';
  return STATUS_LABEL[s.status] ? cancellationDisplay(s).badge : 'Ended';
};

export const Dashboard: React.FC = () => {
  usePageTitle('Dashboard');
  const { user, profile } = useAuth();
  const [sessions, setSessions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const nowMs = useNow();
  const timeZone = resolveTimeZone(user?.timezone);

  const load = useCallback(() => {
    setLoading(true);
    setLoadError(null);
    api
      .get('/counselors/me/sessions')
      .then((res) => {
        syncServerClock(res.data);
        if (res.data.success) setSessions(Array.isArray(res.data.data) ? res.data.data : []);
      })
      .catch((err) => {
        console.warn('Could not load sessions:', describeError(err));
        // Without this the page read as a free day rather than a failed request.
        setLoadError(apiErrorMessage(err, 'Could not load your sessions.'));
      })
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Average of the ratings students left after sessions (deleted ones excluded).
  const feedback = useMemo(() => {
    const ratings = sessions
      .map((s) => s.studentFeedback)
      .filter((f) => f && !f.deletedAt && Number.isInteger(f.rating))
      .map((f) => f.rating as number);
    if (ratings.length === 0) return null;
    return { average: ratings.reduce((a, b) => a + b, 0) / ratings.length, count: ratings.length };
  }, [sessions]);

  const { next, today, needsNotes } = useMemo(() => {
    const upcoming = sessions.filter((s) => bucketOf(s, nowMs) === 'upcoming').sort((a, b) => startOf(a) - startOf(b));
    const nextSession = upcoming[0] || null;
    const todayKey = dayKeyInZone(new Date(nowMs), timeZone);
    const todays = sessions
      .filter((s) => !isCancelled(s) && dayKeyInZone(s.startTime, timeZone) === todayKey && s.id !== nextSession?.id)
      .sort((a, b) => startOf(a) - startOf(b));
    const needs = sessions.filter((s) => bucketOf(s, nowMs) === 'needsNotes').sort((a, b) => startOf(b) - startOf(a));
    return { next: nextSession, today: todays, needsNotes: needs };
  }, [sessions, nowMs, timeZone]);

  const prep = useMemo(() => (next ? prepFor(sessions, next) : null), [sessions, next]);
  const nextFirstName = next?.student?.firstName || 'this student';

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">{greetingFor(nowMs, timeZone, user?.firstName)}</h1>
        <p className="text-sm text-slate-500 mt-1">Times shown in {describeTimeZone(timeZone)}.</p>
      </div>

      <TimeZonePrompt />

      {profile && hasNoHours((profile.availabilities || []).filter((r: any) => r && r.isAvailable !== false)) && (
        <section aria-labelledby="no-hours-title" className="rounded-2xl border border-amber-200 bg-amber-50 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 id="no-hours-title" className="text-sm font-semibold text-amber-900">Students cannot book you yet</h2>
            <p className="text-sm text-amber-800 mt-0.5">You have no weekly hours set, and a day without hours is closed.</p>
          </div>
          <Link
            to="/availability"
            className="min-h-11 px-4 shrink-0 inline-flex items-center justify-center gap-1 rounded-xl bg-white border border-amber-300 text-sm font-semibold text-amber-900 hover:bg-amber-100"
          >
            <span>Set weekly hours</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </section>
      )}

      {loading ? (
        <div className="space-y-6" aria-busy="true" aria-label="Loading your sessions">
          <div className={`${card} p-5 space-y-4 animate-pulse`}>
            <div className="h-4 w-20 rounded bg-slate-100" />
            <div className="h-6 w-48 rounded bg-slate-100" />
            <div className="h-4 w-40 rounded bg-slate-100" />
            <div className="h-12 w-full sm:w-32 rounded-xl bg-slate-100" />
          </div>
          <div className={`${card} p-5 space-y-3 animate-pulse`}>
            <div className="h-4 w-16 rounded bg-slate-100" />
            <div className="h-10 rounded bg-slate-100" />
            <div className="h-10 rounded bg-slate-100" />
          </div>
        </div>
      ) : loadError ? (
        <div role="alert" className={`${card} border-rose-200 p-6 text-center space-y-3`}>
          <AlertCircle className="w-6 h-6 text-rose-500 mx-auto" aria-hidden="true" />
          <p className="text-sm text-rose-700">{loadError}</p>
          <p className="text-xs text-slate-500">Your sessions are not shown until this loads, so an empty page here does not mean a free day.</p>
          <button
            onClick={load}
            className="min-h-11 px-5 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm rounded-xl"
          >
            Retry
          </button>
        </div>
      ) : (
        <>
          <section aria-labelledby="next-up-title" className={`${card} p-5 sm:p-6`}>
            <h2 id="next-up-title" className="text-xs font-semibold text-slate-500">Next up</h2>
            {next ? (
              <div className="mt-3 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-xl font-semibold text-slate-900 truncate">{studentName(next)}</p>
                  {/* Day, start and end: "Today, 9:00 AM – 10:00 AM" reads faster than a full date.
                      An end on another day names that day: "Today, 11:30 PM – Tomorrow, 12:30 AM". */}
                  <p className="mt-1 text-sm text-slate-700">
                    {formatDayAndClock(next.startTime, timeZone, nowMs)} –{' '}
                    {dayKeyInZone(new Date(endOf(next)), timeZone) === dayKeyInZone(next.startTime, timeZone)
                      ? formatClock(new Date(endOf(next)), timeZone)
                      : formatDayAndClock(new Date(endOf(next)).toISOString(), timeZone, nowMs)}
                  </p>
                  <p className="mt-0.5 text-sm font-medium text-indigo-700">
                    {describeSessionTiming(startOf(next), endOf(next), nowMs)}
                  </p>
                </div>
                {canJoin(next, nowMs) ? (
                  <a
                    href={meetingLinkOf(next) ?? undefined}
                    target="_blank"
                    rel="noreferrer"
                    className="min-h-12 px-6 inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-base font-semibold shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
                  >
                    <Video className="w-5 h-5" aria-hidden="true" />
                    Join<span className="sr-only"> session with {studentName(next)}</span>
                  </a>
                ) : inJoinWindow(next, nowMs) ? (
                  <p className="text-sm font-medium text-amber-800 shrink-0">Link not ready yet</p>
                ) : (
                  <p className="text-sm text-slate-600 shrink-0 inline-flex items-center gap-1.5">
                    <Video className="w-4 h-4 text-slate-400" aria-hidden="true" />
                    <span>Join opens at {formatClock(new Date(startOf(next) - JOIN_OPENS_MS), timeZone)}</span>
                  </p>
                )}
              </div>
            ) : (
              <div className="mt-2 space-y-1">
                <p className="text-sm text-slate-600">No upcoming sessions.</p>
                <p className="text-sm text-slate-600">
                  Students book from your weekly hours.{' '}
                  <Link to="/availability" className="font-semibold text-indigo-700 hover:underline">
                    Check your availability
                  </Link>
                </p>
              </div>
            )}

            {next && prep && (
              <div role="group" className="mt-5 pt-4 border-t border-slate-100 space-y-2" aria-label={`Before your session with ${studentName(next)}`}>
                {prep.previous ? (
                  <>
                    <p className="text-sm text-slate-700">
                      <span className="font-semibold text-slate-900">Session {prep.sessionNumber}</span> with {nextFirstName}
                      {' · '}last seen {formatRelativeDay(prep.previous.startTime, timeZone, nowMs)}
                    </p>
                    {prep.previous.engagement !== null && (
                      <p
                        className={`text-sm ${prep.previous.engagement === 1 ? 'font-medium text-amber-800' : 'text-slate-700'}`}
                      >
                        Engagement last time: {ENGAGEMENT_WORDS[prep.previous.engagement] || prep.previous.engagement}
                        {prep.previous.engagement > 1 && ` (${prep.previous.engagement} of 5)`}
                      </p>
                    )}
                    {prep.lastNote ? (
                      <div className="rounded-xl bg-slate-50 p-3">
                        <p className="text-xs font-semibold text-slate-600 flex items-center gap-1.5">
                          <FileText className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                          <span>Your last note{prep.lastNote.title ? `: ${prep.lastNote.title}` : ''}</span>
                        </p>
                        {/* Text only, never HTML. */}
                        <p className="mt-1 text-sm text-slate-700 line-clamp-3 whitespace-pre-wrap break-words">
                          {prep.lastNote.content}
                        </p>
                      </div>
                    ) : (
                      <p className="text-sm text-slate-500">No final note from earlier sessions.</p>
                    )}
                    <Link
                      to={`/students?student=${encodeURIComponent(next.student.id)}`}
                      className="min-h-11 inline-flex items-center gap-1 text-sm font-semibold text-indigo-700 hover:underline"
                    >
                      <span>Open {nextFirstName}&apos;s history</span>
                      <ArrowRight className="w-4 h-4" aria-hidden="true" />
                    </Link>
                  </>
                ) : (
                  <p className="text-sm text-slate-700">First session with {nextFirstName}.</p>
                )}
              </div>
            )}
          </section>

          <section aria-labelledby="today-title" className={`${card} p-5 sm:p-6`}>
            <h2 id="today-title" className="text-xs font-semibold text-slate-500">Today</h2>
            {today.length === 0 ? (
              <p className="mt-2 text-sm text-slate-600">{next && dayKeyInZone(next.startTime, timeZone) === dayKeyInZone(new Date(nowMs), timeZone) ? 'Nothing else today.' : 'No sessions today.'}</p>
            ) : (
              <ul className="mt-2 divide-y divide-slate-100">
                {today.map((s) => {
                  const ended = nowMs >= endOf(s);
                  return (
                    <li key={s.id} className="flex items-center gap-3 min-h-11 py-1">
                      <span className="w-[4.75rem] whitespace-nowrap shrink-0 text-sm font-semibold tabular-nums text-slate-900">{formatClock(s.startTime, timeZone)}</span>
                      <Link
                        to={`/sessions?session=${encodeURIComponent(s.id)}`}
                        className="flex-1 min-w-0 min-h-11 inline-flex items-center text-sm text-slate-800 hover:text-indigo-700 hover:underline"
                      >
                        <span className="truncate">{studentName(s)}</span>
                      </Link>
                      {/* Back-to-back sessions: the second one's room opens while the
                          first is still Next up, so it needs its own Join here. */}
                      {!ended && canJoin(s, nowMs) ? (
                        <a
                          href={meetingLinkOf(s) ?? undefined}
                          target="_blank"
                          rel="noreferrer"
                          className="min-h-11 px-3.5 shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-1"
                        >
                          <Video className="w-4 h-4" aria-hidden="true" />
                          Join<span className="sr-only"> session with {studentName(s)}</span>
                        </a>
                      ) : (
                        <span className="text-xs text-slate-500 shrink-0">
                          {ended ? endedLabel(s, nowMs) : describeSessionTiming(startOf(s), endOf(s), nowMs).replace('Starts ', '')}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {needsNotes.length > 0 && (
            <section aria-labelledby="attention-title" className={`${card} p-5 sm:p-6`}>
              <div className="flex items-center justify-between gap-3">
                <h2 id="attention-title" className="text-xs font-semibold text-slate-500">
                  Needs attention
                </h2>
                <Link
                  to="/sessions?tab=needs-notes"
                  className="min-h-11 inline-flex items-center gap-1 text-sm font-semibold text-indigo-700 hover:underline"
                >
                  <span>View all {needsNotes.length}</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
              </div>
              <p className="text-sm text-slate-600">
                {needsNotes.length === 1 ? '1 session ended without' : `${needsNotes.length} sessions ended without`} a status or a final note.
              </p>
              <ul className="mt-2 divide-y divide-slate-100">
                {needsNotes.slice(0, 3).map((s) => (
                  <li key={s.id} className="flex items-center justify-between gap-3 min-h-11 py-1">
                    <Link
                      to={`/sessions?session=${encodeURIComponent(s.id)}`}
                      className="min-w-0 min-h-11 inline-flex items-center text-sm font-medium text-slate-800 hover:text-indigo-700 hover:underline"
                    >
                      <span className="truncate">{studentName(s)}</span>
                    </Link>
                    <span className="text-xs text-slate-500 shrink-0">{formatDayAndClock(s.startTime, timeZone, nowMs)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {feedback && (
            <section aria-labelledby="feedback-title" className={`${card} p-5 sm:p-6`}>
              <h2 id="feedback-title" className="text-xs font-semibold text-slate-500">Student feedback</h2>
              <div className="mt-2 flex items-center justify-between gap-3">
                <p className="flex items-center gap-2 text-sm text-slate-700">
                  <Star className="w-5 h-5 fill-amber-400 text-amber-400" aria-hidden="true" />
                  <span className="text-xl font-semibold text-slate-900 tabular-nums">{feedback.average.toFixed(1)}</span>
                  <span>
                    average from {feedback.count} {feedback.count === 1 ? 'rating' : 'ratings'}
                  </span>
                </p>
                <Link
                  to="/sessions?tab=past"
                  className="min-h-11 inline-flex items-center gap-1 text-sm font-semibold text-indigo-700 hover:underline shrink-0"
                >
                  <span>See comments</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
};
