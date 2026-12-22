import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, apiErrorMessage } from '../api';
import { Users, FileText, CalendarDays, AlertCircle, Star } from 'lucide-react';
import { usePageTitle } from '../lib/usePageTitle';
import { useAuth } from '../context/AuthContext';
import { describeTimeZone, formatDate, formatSessionTime, resolveTimeZone } from '../utils/time';
import { useNow } from '../lib/useNow';
import { syncServerClock } from '../lib/serverClock';
import { orderStudents } from '../utils/studentList';
import { bucketOf, cancellationDisplay, isCancelled, startOf, studentFeedbackOf } from '../utils/sessionState';

export const StudentTimeline: React.FC = () => {
  usePageTitle('Students');
  const { user } = useAuth();
  const timeZone = resolveTimeZone(user?.timezone);
  const [sessions, setSessions] = useState<any[]>([]);
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [timeline, setTimeline] = useState<{ student: any; sessions: any[]; notes: any[] } | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [timelineLoading, setTimelineLoading] = useState(false);
  const [timelineError, setTimelineError] = useState<string | null>(null);

  const [historyAttempt, setHistoryAttempt] = useState(0);

  // Neither request had a catch: a failure left "Loading students..." on screen
  // forever (setLoading sat inside .then), and an unhandled rejection in the console.
  const loadStudents = useCallback(() => {
    setLoading(true);
    setLoadError(null);
    api
      .get('/counselors/me/sessions')
      .then((res) => {
        syncServerClock(res.data);
        if (res.data.success) {
          setSessions(Array.isArray(res.data.data) ? res.data.data : []);
        }
      })
      .catch((err) => setLoadError(apiErrorMessage(err, 'Could not load your students.')))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadStudents();
  }, [loadStudents]);

  useEffect(() => {
    if (!selectedStudentId) return;
    let cancelled = false;
    // Clear the previous student's record first, so a slow response never shows
    // one student's clinical notes under another student's name.
    setTimeline(null);
    setTimelineError(null);
    setTimelineLoading(true);
    api
      .get(`/counselors/me/students/${selectedStudentId}/timeline`)
      .then((res) => {
        if (!cancelled && res.data.success) {
          // Missing lists count as empty, so an unexpected response never takes the page down.
          const data = res.data.data || {};
          setTimeline({
            ...data,
            sessions: Array.isArray(data.sessions) ? data.sessions : [],
            notes: Array.isArray(data.notes) ? data.notes : [],
          });
        }
      })
      .catch((err) => {
        if (!cancelled) setTimelineError(apiErrorMessage(err, 'Could not load this student\'s history.'));
      })
      .finally(() => {
        if (!cancelled) setTimelineLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedStudentId, historyAttempt]);

  // Students the counselor has actually seen or will see: a student whose only
  // sessions were cancelled is not listed. Most recent session first.
  const nowMs = useNow();
  const students = useMemo(() => orderStudents(sessions, nowMs), [sessions, nowMs]);
  const detailRef = useRef<HTMLDivElement | null>(null);
  const nextWithStudent = useMemo(
    () =>
      (timeline?.sessions || [])
        .filter((s: any) => !isCancelled(s) && startOf(s) > nowMs)
        .sort((a: any, b: any) => startOf(a) - startOf(b))[0] || null,
    [timeline, nowMs]
  );

  // The history lists every session, cancelled and expired ones too, so the count does as well
  // and says how many of them did not go ahead.
  const notHeld = (timeline?.sessions || []).filter((s: any) => isCancelled(s));
  const cancelledCount = notHeld.length;
  const notHeldLabel = notHeld.some((s: any) => s.status === 'EXPIRED') ? 'cancelled or expired' : 'cancelled';

  // ?student=<id> (from the dashboard's Next up) opens that student when they are
  // in the counselor's list; otherwise the first student of that order. Once,
  // without overriding a later pick.
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedId = searchParams.get('student');
  useEffect(() => {
    if (selectedStudentId || students.length === 0) return;
    const requested = requestedId && students.find((s) => s.id === requestedId);
    setSelectedStudentId(requested ? requested.id : students[0].id);
  }, [students, selectedStudentId, requestedId]);

  const pickStudent = (id: string) => {
    setSelectedStudentId(id);
    setSearchParams({ student: id }, { replace: true });
    // On a phone the detail sits below the list; bring it into view.
    if (window.matchMedia('(max-width: 1023px)').matches) {
      const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      detailRef.current?.scrollIntoView({ block: 'start', behavior: calm ? 'auto' : 'smooth' });
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6 sm:space-y-8">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 flex items-center gap-3">
          <Users className="w-7 h-7 text-indigo-600" aria-hidden="true" />
          <span>Students</span>
        </h1>
        <p className="text-slate-500 text-sm mt-1">
          Your sessions and notes with each student you have seen or will see. Times in {describeTimeZone(timeZone)}.
        </p>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 lg:gap-8 animate-pulse" aria-busy="true" aria-label="Loading your students">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-3">
            {[0, 1, 2].map((i) => <div key={i} className="h-12 rounded-xl bg-slate-100" />)}
          </div>
          <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 p-6 space-y-3">
            <div className="h-6 w-40 rounded bg-slate-100" />
            <div className="h-16 rounded-xl bg-slate-100" />
            <div className="h-16 rounded-xl bg-slate-100" />
          </div>
        </div>
      ) : loadError ? (
        <div className="p-6 text-center bg-white rounded-2xl border border-rose-200 space-y-3" role="alert">
          <AlertCircle className="w-6 h-6 text-rose-500 mx-auto" aria-hidden="true" />
          <p className="text-sm text-rose-700">{loadError}</p>
          <button
            type="button"
            onClick={loadStudents}
            className="min-h-11 px-5 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm rounded-xl"
          >
            Retry
          </button>
        </div>
      ) : students.length === 0 ? (
        <div className="p-10 text-center bg-white rounded-2xl border border-slate-200 space-y-1">
          <p className="text-sm font-semibold text-slate-800">No students yet</p>
          <p className="text-sm text-slate-500">A student appears here once they book a session with you.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 lg:gap-8">
          {/* Student Selector Sidebar */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 h-fit">
            <h2 className="font-semibold text-sm text-slate-500">
              Students ({students.length})
            </h2>
            <div className="space-y-2">
              {students.map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => pickStudent(st.id)}
                  aria-current={selectedStudentId === st.id ? 'true' : undefined}
                  className={`w-full text-left p-3.5 rounded-xl transition-all flex items-center space-x-3 ${
                    selectedStudentId === st.id
                      ? 'bg-indigo-50 border border-indigo-200 text-indigo-900 font-semibold'
                      : 'hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <div aria-hidden="true" className="w-9 h-9 rounded-xl bg-indigo-100 text-indigo-700 font-semibold flex items-center justify-center text-sm shrink-0">
                    {st.firstName?.[0]}
                  </div>
                  <div className="truncate">
                    <p className="font-semibold text-sm truncate">{st.firstName} {st.lastName}</p>
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Student Detailed Timeline */}
          <div ref={detailRef} className="lg:col-span-2 space-y-6 scroll-mt-20">
            {timeline ? (
              <>
                <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <h2 className="text-xl font-semibold text-slate-900 break-words">
                      {timeline.student?.firstName} {timeline.student?.lastName}
                    </h2>
                    {nextWithStudent && (
                      <p className="mt-1 text-sm text-indigo-700 font-medium">
                        Next session {formatSessionTime(nextWithStudent.startTime, timeZone)}
                      </p>
                    )}
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-xs font-semibold text-slate-500 block">Sessions</span>
                    <span className="text-2xl font-semibold text-indigo-600">{timeline.sessions?.length ?? 0}</span>
                    {cancelledCount > 0 && (
                      <span className="text-xs text-slate-500 block">{cancelledCount} {notHeldLabel}</span>
                    )}
                  </div>
                </div>

                {/* Sessions with this student, newest first */}
                <section aria-labelledby="student-sessions-title" className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6">
                  <h3 id="student-sessions-title" className="font-semibold text-slate-900 text-base flex items-center gap-2">
                    <CalendarDays className="w-5 h-5 text-indigo-600" aria-hidden="true" />
                    <span>Session history</span>
                  </h3>
                  {!timeline.sessions || timeline.sessions.length === 0 ? (
                    <p className="text-slate-500 text-sm pt-3">No sessions with this student.</p>
                  ) : (
                    <ul className="mt-2 divide-y divide-slate-100">
                      {[...timeline.sessions].sort((a: any, b: any) => startOf(b) - startOf(a)).map((s: any) => {
                        const fb = studentFeedbackOf(s);
                        const engagement = s.counselorFeedback?.rating;
                        return (
                          <li key={s.id} className="py-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                            <Link
                              to={`/sessions?session=${encodeURIComponent(s.id)}`}
                              className={`min-h-11 inline-flex items-center text-sm font-medium hover:underline ${isCancelled(s) ? 'text-slate-500 line-through' : 'text-slate-900'}`}
                            >
                              {formatSessionTime(s.startTime, timeZone)}
                            </Link>
                            <span className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                              {/* An ended session still marked Confirmed was never closed: say so, as the Sessions page does. */}
                              {bucketOf(s, nowMs) === 'needsNotes' && s.status !== 'COMPLETED' ? (
                                <span className="rounded-full bg-amber-50 px-2 py-0.5 font-medium text-amber-800">Status not set</span>
                              ) : (
                                <span className="rounded-full bg-slate-100 px-2 py-0.5 font-medium text-slate-700">
                                  {cancellationDisplay(s).badge}
                                </span>
                              )}
                              {Number.isInteger(engagement) && (
                                <span className={engagement === 1 ? 'font-medium text-amber-800' : undefined}>
                                  Your engagement rating {engagement} of 5{engagement === 1 ? ', flagged for follow-up' : ''}
                                </span>
                              )}
                              {fb && (
                                <span className="inline-flex items-center gap-1" role="img" aria-label={`Student rated ${fb.rating} out of 5`}>
                                  <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" aria-hidden="true" />
                                  <span aria-hidden="true">{fb.rating}</span>
                                </span>
                              )}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>

                {/* Notes Timeline */}
                <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 space-y-6">
                  <h3 className="font-semibold text-slate-900 text-base flex items-center gap-2">
                    <FileText className="w-5 h-5 text-indigo-600" aria-hidden="true" />
                    <span>Notes ({timeline.notes?.length || 0})</span>
                  </h3>

                  {timeline.notes?.length === 0 ? (
                    <p className="text-slate-500 text-sm py-4">No notes created for this student yet.</p>
                  ) : (
                    <div className="space-y-4 relative before:absolute before:inset-0 before:left-3.5 before:w-0.5 before:bg-slate-200">
                      {timeline.notes.map((note) => {
                        const date = new Date(note.createdAt);
                        const noteSession = timeline.sessions?.find((s: any) => s.id === note.sessionId);
                        return (
                          <div key={note.id} className="relative pl-8 space-y-1">
                            <div className="absolute left-1 top-1.5 w-5 h-5 rounded-full bg-indigo-600 border-4 border-white" />
                            <div className="bg-slate-50 rounded-xl p-4 border border-slate-100 space-y-2">
                              <div className="flex justify-between items-start gap-2">
                                <h4 className="font-semibold text-slate-900 text-sm break-words min-w-0">{note.title}</h4>
                                <span className="text-xs font-medium text-slate-500 shrink-0">{formatDate(date, timeZone)}</span>
                              </div>
                              <p className="text-slate-700 text-sm whitespace-pre-wrap break-words">{note.content}</p>
                              {noteSession && (
                                <Link
                                  to={`/sessions?session=${encodeURIComponent(noteSession.id)}`}
                                  className="min-h-11 inline-flex items-center text-xs font-semibold text-indigo-700 hover:underline"
                                >
                                  Session on {formatSessionTime(noteSession.startTime, timeZone)}
                                </Link>
                              )}
                              <div className="flex flex-wrap gap-1.5">
                                {note.isDraft && (
                                  <span className="inline-block px-2 py-0.5 bg-slate-200 text-slate-700 rounded text-2xs font-semibold">
                                    Draft
                                  </span>
                                )}
                                {note.isPrivate && (
                                  <span className="inline-block px-2 py-0.5 bg-amber-100 text-amber-800 rounded text-2xs font-semibold">
                                    Private
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </>
            ) : timelineError ? (
              <div className="p-6 text-center bg-white rounded-2xl border border-rose-200 space-y-3" role="alert">
                <p className="text-sm text-rose-700">{timelineError}</p>
                <button
                  type="button"
                  onClick={() => setHistoryAttempt((n) => n + 1)}
                  className="min-h-11 px-5 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm rounded-xl"
                >
                  Retry
                </button>
              </div>
            ) : timelineLoading ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-3 animate-pulse" aria-busy="true" aria-label="Loading this student's history">
                <div className="h-6 w-40 rounded bg-slate-100" />
                <div className="h-16 rounded-xl bg-slate-100" />
              </div>
            ) : (
              <div className="p-8 text-center text-slate-500 text-sm">Pick a student to see their sessions and notes.</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
