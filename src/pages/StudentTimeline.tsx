import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, apiErrorMessage } from '../api';
import { Users, FileText } from 'lucide-react';
import { usePageTitle } from '../lib/usePageTitle';
import { useAuth } from '../context/AuthContext';
import { formatDate, formatSessionTime, resolveTimeZone } from '../utils/time';
import { useNow } from '../lib/useNow';
import { countedSessions, orderStudents } from '../utils/studentList';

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

  // Neither request had a catch: a failure left "Loading students..." on screen
  // forever (setLoading sat inside .then), and an unhandled rejection in the console.
  useEffect(() => {
    api
      .get('/counselors/me/sessions')
      .then((res) => {
        if (res.data.success) {
          setSessions(res.data.data);
        }
      })
      .catch((err) => setLoadError(apiErrorMessage(err, 'Could not load your students. Please refresh to try again.')))
      .finally(() => setLoading(false));
  }, []);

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
          setTimeline(res.data.data);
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
  }, [selectedStudentId]);

  // Students the counselor has actually seen or will see: a student whose only
  // sessions were cancelled is not listed. Most recent session first.
  const nowMs = useNow();
  const students = useMemo(() => orderStudents(sessions, nowMs), [sessions, nowMs]);
  const detailRef = useRef<HTMLDivElement | null>(null);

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
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 flex items-center space-x-3">
          <Users className="w-7 h-7 text-indigo-600" />
          <span>Student Notes & History Timeline</span>
        </h1>
        <p className="text-slate-500 text-sm mt-1">
          View comprehensive student histories, cumulative notes across all past sessions, and clinical progress.
        </p>
      </div>

      {loading ? (
        <div className="p-8 text-center text-slate-500 text-sm">Loading students...</div>
      ) : loadError ? (
        <div className="p-8 text-center text-rose-700 bg-white rounded-2xl border border-rose-200 text-sm" role="alert">
          {loadError}
        </div>
      ) : students.length === 0 ? (
        <div className="p-12 text-center text-slate-500 bg-white rounded-2xl border border-slate-200 text-sm">
          No student histories available yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Student Selector Sidebar */}
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4 h-fit">
            <h3 className="font-semibold text-slate-900 text-sm text-slate-500">
              Select Student ({students.length})
            </h3>
            <div className="space-y-2">
              {students.map((st) => (
                <button
                  key={st.id}
                  onClick={() => pickStudent(st.id)}
                  aria-current={selectedStudentId === st.id ? 'true' : undefined}
                  className={`w-full text-left p-3.5 rounded-xl transition-all flex items-center space-x-3 ${
                    selectedStudentId === st.id
                      ? 'bg-indigo-50 border border-indigo-200 text-indigo-900 font-semibold'
                      : 'hover:bg-slate-50 text-slate-700'
                  }`}
                >
                  <div className="w-9 h-9 rounded-xl bg-indigo-100 text-indigo-700 font-semibold flex items-center justify-center text-sm shrink-0">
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
                <div className="bg-white rounded-2xl border border-slate-200 p-6 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <h2 className="text-xl font-semibold text-slate-900">
                      {timeline.student?.firstName} {timeline.student?.lastName}
                    </h2>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-xs font-semibold text-slate-500 block">Sessions</span>
                    <span className="text-2xl font-semibold text-indigo-600">{countedSessions(timeline.sessions).length}</span>
                  </div>
                </div>

                {/* Notes Timeline */}
                <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-6">
                  <h3 className="font-semibold text-slate-900 text-base flex items-center space-x-2">
                    <FileText className="w-5 h-5 text-indigo-600" />
                    <span>Cumulative Notes History ({timeline.notes?.length || 0})</span>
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
                                    Private Counselor Note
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
              <div className="p-8 text-center text-rose-700 bg-white rounded-2xl border border-rose-200 text-sm" role="alert">
                {timelineError}
              </div>
            ) : timelineLoading ? (
              <div className="p-8 text-center text-slate-500 text-sm">Loading history...</div>
            ) : (
              <div className="p-8 text-center text-slate-500">Select a student to view timeline</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
