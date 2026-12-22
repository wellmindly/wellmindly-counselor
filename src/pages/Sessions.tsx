import React, { useState, useEffect, useMemo, useLayoutEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, apiErrorMessage } from '../api';
import { useAuth } from '../context/AuthContext';
import { Modal } from '../components/Modal';
import { SessionRow } from '../components/sessions/SessionRow';
import { formatSessionTime, resolveTimeZone, dayKeyInZone, formatDayHeading, describeTimeZone } from '../utils/time';
import { usePageTitle } from '../lib/usePageTitle';
import { useNow } from '../lib/useNow';
import { syncServerClock } from '../lib/serverClock';
import { bucketOf, startOf } from '../utils/sessionState';
import type { CounselorStatusChange, SessionBucket } from '../utils/sessionState';
import { readFlagRiskResponse } from '../utils/riskFlag';
import { Search, AlertCircle, CheckCircle2, X, Flag } from 'lucide-react';

const STATUS_CHANGE_COPY: Record<
  CounselorStatusChange,
  { button: string; title: string; confirm: string; done: string; body: (name: string, when: string) => string }
> = {
  COMPLETED: {
    button: 'Mark Completed',
    title: 'Mark this session as completed?',
    confirm: 'Mark Completed',
    done: 'Session marked as completed.',
    body: (name, when) => `This records that your session with ${name} on ${when} took place. It can't be undone.`,
  },
  NO_SHOW: {
    button: 'Mark No-show',
    title: 'Mark this session as a no-show?',
    confirm: 'Mark No-show',
    done: 'Session marked as a no-show.',
    body: (name, when) => `This records that ${name} did not attend the session on ${when}. It can't be undone.`,
  },
  CANCELLED_BY_COUNSELOR: {
    button: 'Cancel Session',
    title: 'Cancel this session?',
    confirm: 'Cancel Session',
    done: 'Session cancelled. The student can see the cancellation in their app.',
    body: (name, when) =>
      `${name} will be emailed that the session on ${when} is cancelled, and the slot opens up again. This can't be undone.`,
  },
};

const ENGAGEMENT_OPTIONS = [
  { value: 5, label: '5 - Excellent' },
  { value: 4, label: '4 - Good' },
  { value: 3, label: '3 - Moderate' },
  { value: 2, label: '2 - Low engagement' },
];

const PAGE_SIZE = 15;

export const Sessions: React.FC = () => {
  usePageTitle('Sessions');
  const { user } = useAuth();
  const timeZone = resolveTimeZone(user?.timezone);
  const [sessions, setSessions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  // Active Modals state
  const [activeSessionNote, setActiveSessionNote] = useState<any | null>(null);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [isPrivate, setIsPrivate] = useState(true);
  const [savingNote, setSavingNote] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);
  // The draft being continued, if the modal was opened from a draft rather than "Add Note".
  const [editingNote, setEditingNote] = useState<any | null>(null);
  // Finalising cannot be undone, so it asks first. While true, the note modal is swapped for the
  // confirmation (one dialog at a time); the note's text stays in state either way.
  const [confirmingFinal, setConfirmingFinal] = useState(false);

  const [statusAction, setStatusAction] = useState<{ session: any; status: CounselorStatusChange } | null>(null);
  const [statusReason, setStatusReason] = useState('');
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [statusError, setStatusError] = useState<string | null>(null);

  const [activeMailStudent, setActiveMailStudent] = useState<any | null>(null);
  const [mailSubject, setMailSubject] = useState('');
  const [mailMessage, setMailMessage] = useState('');
  const [sendingMail, setSendingMail] = useState(false);

  const [activeFeedbackSession, setActiveFeedbackSession] = useState<any | null>(null);
  // No default: a pre-selected "5 - Excellent" saved a made-up rating with one tap.
  const [feedbackRating, setFeedbackRating] = useState<number | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackSummary, setFeedbackSummary] = useState('');
  const [submittingFeedback, setSubmittingFeedback] = useState(false);

  // Flag for urgent follow-up (POST /me/sessions/:id/flag-risk)
  const [flagSession, setFlagSession] = useState<any | null>(null);
  const [flagNote, setFlagNote] = useState('');
  const [flagging, setFlagging] = useState(false);
  const [flagError, setFlagError] = useState<string | null>(null);

  // Success and Error banner state
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);
  const [bannerError, setBannerError] = useState<string | null>(null);

  // `silent` refreshes after an action without blanking the list behind a spinner.
  const fetchSessions = (silent = false) => {
    if (!silent) setLoading(true);
    setLoadError(null);
    api
      .get('/counselors/me/sessions')
      .then((res) => {
        syncServerClock(res.data);
        if (res.data.success) {
          setSessions(Array.isArray(res.data.data) ? res.data.data : []);
        }
      })
      .catch((err) => {
        // There was no catch here: a failed load was an unhandled rejection and the
        // page claimed "No sessions found", indistinguishable from an empty diary.
        if (!silent) setLoadError(apiErrorMessage(err, 'Could not load your sessions. Please try again.'));
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    fetchSessions();
  }, []);

  const openNewNote = (session: any) => {
    setActiveSessionNote(session);
    setEditingNote(null);
    setNoteTitle(`Note for ${session.student?.firstName}`);
    setNoteContent('');
    setIsPrivate(true);
    setNoteError(null);
  };

  const openDraft = (session: any, note: any) => {
    setActiveSessionNote(session);
    setEditingNote(note);
    setNoteTitle(note.title || '');
    setNoteContent(note.content || '');
    setIsPrivate(note.isPrivate ?? true);
    setNoteError(null);
  };

  const closeNoteModal = () => {
    setActiveSessionNote(null);
    setEditingNote(null);
    setConfirmingFinal(false);
  };

  // The final save checks the note first, then asks before it saves.
  const requestFinalise = () => {
    if (!noteContent.trim()) {
      setNoteError('Write the note before saving it.');
      return;
    }
    setNoteError(null);
    setConfirmingFinal(true);
  };

  /* Drafts can be saved and reopened as often as needed. Finalising (a new note
     saved as final, or a draft sent with isDraft:false) makes it part of the
     clinical record, which the API then refuses to edit (409 NOTE_FINALISED). */
  const handleSaveNote = async (asDraft: boolean) => {
    if (!activeSessionNote) return;
    // The API stores whatever it is given, so an accidental tap on Save used to
    // file an empty clinical note that then showed up as "Latest Note".
    if (!noteContent.trim()) {
      setNoteError('Write the note before saving it.');
      return;
    }
    setNoteError(null);
    setSavingNote(true);
    setBannerMessage(null);
    setBannerError(null);
    const body = { title: noteTitle, content: noteContent, isPrivate, isDraft: asDraft };
    try {
      if (editingNote) {
        await api.put(`/counselors/me/sessions/${activeSessionNote.id}/notes/${editingNote.id}`, body);
      } else {
        await api.post(`/counselors/me/sessions/${activeSessionNote.id}/notes`, body);
      }
      closeNoteModal();
      setBannerMessage(asDraft ? 'Draft saved. You can finish it later from the session row.' : 'Session note finalised.');
      fetchSessions(true);
    } catch (err: any) {
      // Keep the modal open so the text isn't lost; show why it failed there.
      setConfirmingFinal(false);
      setNoteError(apiErrorMessage(err, 'Failed to save session note.'));
      // e.g. 409 NOTE_FINALISED: someone finalised it in another tab.
      if (err?.response?.status === 409) fetchSessions(true);
    } finally {
      setSavingNote(false);
    }
  };

  const openStatusAction = (session: any, status: CounselorStatusChange) => {
    setStatusAction({ session, status });
    setStatusReason('');
    setStatusError(null);
  };

  const handleStatusChange = async () => {
    if (!statusAction) return;
    const { session, status } = statusAction;
    setUpdatingStatus(true);
    setStatusError(null);
    setBannerMessage(null);
    setBannerError(null);
    try {
      const res = await api.patch(`/counselors/me/sessions/${session.id}/status`, {
        status,
        ...(status === 'CANCELLED_BY_COUNSELOR' && statusReason.trim() ? { reason: statusReason.trim() } : {}),
      });
      const updated = res.data?.data;
      // Patch the card at once (the response has no student/notes includes),
      // then refresh quietly so everything else stays in step.
      setSessions((prev) =>
        prev.map((s) =>
          s.id === session.id
            ? {
                ...s,
                status: updated?.status || status,
                cancellationReason: updated?.cancellationReason ?? s.cancellationReason,
                cancelledBy: updated?.cancelledBy ?? s.cancelledBy,
              }
            : s
        )
      );
      setStatusAction(null);
      setBannerMessage(STATUS_CHANGE_COPY[status].done);
      fetchSessions(true);
    } catch (err: any) {
      setStatusError(apiErrorMessage(err, 'Could not update the session. Please try again.'));
      // 409 means our copy is stale (student cancelled, time passed, another tab).
      if (err?.response?.status === 409 || err?.response?.status === 404) fetchSessions(true);
    } finally {
      setUpdatingStatus(false);
    }
  };

  const handleSendMail = async () => {
    if (!activeMailStudent) return;
    setSendingMail(true);
    setBannerMessage(null);
    setBannerError(null);
    try {
      await api.post(`/counselors/me/students/${activeMailStudent.student.id}/send-email`, {
        subject: mailSubject,
        message: mailMessage,
      });
      setBannerMessage(`Direct email queued for ${activeMailStudent.student.firstName}!`);
      setActiveMailStudent(null);
    } catch (err: any) {
      setBannerError(apiErrorMessage(err, 'Failed to send direct email.'));
    } finally {
      setSendingMail(false);
    }
  };

  const handleSubmitFeedback = async () => {
    if (!activeFeedbackSession) return;
    const session = activeFeedbackSession;
    if (feedbackRating === null) {
      setFeedbackError('Choose how engaged the student was before saving.');
      return;
    }
    setFeedbackError(null);
    setSubmittingFeedback(true);
    setBannerMessage(null);
    setBannerError(null);
    try {
      await api.post(`/counselors/me/sessions/${session.id}/feedback`, {
        rating: feedbackRating,
        summaryNote: feedbackSummary,
      });
      setActiveFeedbackSession(null);
      if (feedbackRating === 1) {
        /* The backend flags a 1-star rating to the Wellmindly team on its own.
           Asking flag-risk as well confirms it: it answers alreadyFlagged:true
           when that automatic flag exists (the backend dedupes), or records one
           if the automatic flag failed. Only a confirmed flag says "alerted". */
        let alerted = false;
        try {
          alerted = readFlagRiskResponse((await api.post(`/counselors/me/sessions/${session.id}/flag-risk`, {})).data).alerted;
        } catch {
          alerted = false;
        }
        if (alerted) {
          setBannerMessage('Engagement saved. The Wellmindly team has been alerted and will follow up. If a student may be at risk, follow your safeguarding procedure now.');
        } else {
          setBannerError('Engagement saved, but we could not confirm the Wellmindly team was alerted. Follow your safeguarding procedure now, then use "Flag for urgent follow-up" on the session.');
        }
      } else {
        setBannerMessage('Engagement saved.');
      }
      fetchSessions(true);
    } catch (err: any) {
      setFeedbackError(apiErrorMessage(err, 'Could not save. Please try again.'));
    } finally {
      setSubmittingFeedback(false);
    }
  };

  const handleFlag = async () => {
    if (!flagSession) return;
    setFlagging(true);
    setFlagError(null);
    setBannerMessage(null);
    setBannerError(null);
    try {
      const note = flagNote.trim();
      const res = await api.post(`/counselors/me/sessions/${flagSession.id}/flag-risk`, note ? { note } : {});
      const outcome = readFlagRiskResponse(res.data);
      setFlagSession(null);
      /* Once the flag is recorded, close the After session sheet too, so it
         does not reappear over the confirmation banner. If the flag was not
         confirmed, the sheet stays so what was typed is not lost. */
      if (outcome.alerted) setActiveFeedbackSession(null);
      if (!outcome.alerted) {
        setBannerError('We could not confirm the flag was recorded. Follow your safeguarding procedure now and try again.');
      } else if (outcome.emailUnconfirmed) {
        setBannerError('Flag recorded, but the email to the Wellmindly team could not be confirmed. Follow your safeguarding procedure now.');
      } else {
        setBannerMessage('The Wellmindly team has been alerted and will follow up. If a student may be at risk, follow your safeguarding procedure now.');
      }
    } catch (err: any) {
      setFlagError(apiErrorMessage(err, 'Could not flag this session. Follow your safeguarding procedure now and try again.'));
    } finally {
      setFlagging(false);
    }
  };

  const nowMs = useNow();

  const TABS: { id: SessionBucket; param: string; label: string; empty: string }[] = [
    { id: 'upcoming', param: 'upcoming', label: 'Upcoming', empty: 'No upcoming sessions.' },
    {
      id: 'needsNotes',
      param: 'needs-notes',
      label: 'Needs notes',
      empty: 'Nothing waiting. Ended sessions that still need a status or a final note show up here.',
    },
    { id: 'past', param: 'past', label: 'Past', empty: 'No past sessions yet.' },
    { id: 'cancelled', param: 'cancelled', label: 'Cancelled', empty: 'No cancelled sessions.' },
  ];
  const [searchParams, setSearchParams] = useSearchParams();
  // ?session=<id> (from a note on the Students page) opens the tab that holds
  // that session and highlights its row. Picking a tab drops the parameter.
  const focusId = searchParams.get('session');
  const focusSession = focusId ? sessions.find((s) => s.id === focusId) : undefined;
  const focusBucket = focusSession ? bucketOf(focusSession, nowMs) : null;
  const activeTab =
    TABS.find((t) => t.id === focusBucket) || TABS.find((t) => t.param === searchParams.get('tab')) || TABS[0];
  const selectTab = (param: string) => {
    setSearchParams(param === 'upcoming' ? {} : { tab: param }, { replace: true });
    setVisible(PAGE_SIZE);
  };
  const [visible, setVisible] = useState(PAGE_SIZE);

  // Day headers stick just under the (sticky) site header, whatever its height is.
  const [navHeight, setNavHeight] = useState(65);
  useLayoutEffect(() => {
    const measure = () => setNavHeight(document.querySelector('header')?.getBoundingClientRect().height || 65);
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  const { buckets, counts } = useMemo(() => {
    const q = search.trim().toLowerCase();
    const out: Record<SessionBucket, any[]> = { upcoming: [], needsNotes: [], past: [], cancelled: [] };
    for (const s of sessions) {
      const name = `${s.student?.firstName || ''} ${s.student?.lastName || ''}`.toLowerCase();
      if (q && !name.includes(q)) continue;
      out[bucketOf(s, nowMs)].push(s);
    }
    // Upcoming reads soonest first; everything else most recent first.
    out.upcoming.sort((a, b) => startOf(a) - startOf(b));
    (['needsNotes', 'past', 'cancelled'] as SessionBucket[]).forEach((k) => out[k].sort((a, b) => startOf(b) - startOf(a)));
    return {
      buckets: out,
      counts: {
        upcoming: out.upcoming.length,
        needsNotes: out.needsNotes.length,
        past: out.past.length,
        cancelled: out.cancelled.length,
      } as Record<SessionBucket, number>,
    };
  }, [sessions, search, nowMs]);

  const list = buckets[activeTab.id];
  const focusIndex = focusId ? list.findIndex((s) => s.id === focusId) : -1;
  const shown = list.slice(0, Math.max(visible, focusIndex + 1));
  const groups = useMemo(() => {
    const out: { key: string; heading: string; items: any[] }[] = [];
    for (const s of shown) {
      const key = dayKeyInZone(s.startTime, timeZone);
      const last = out[out.length - 1];
      if (last && last.key === key) last.items.push(s);
      else out.push({ key, heading: formatDayHeading(s.startTime, timeZone, nowMs), items: [s] });
    }
    return out;
  }, [shown, timeZone, nowMs]);

  const rowHandlers = {
    onNote: openNewNote,
    onDraft: openDraft,
    onEmail: (session: any) => {
      setActiveMailStudent(session);
      setMailSubject(`Follow-up regarding your session`);
      setMailMessage('');
    },
    onFeedback: (session: any) => {
      setActiveFeedbackSession(session);
      setFeedbackRating(null);
      setFeedbackError(null);
      setFeedbackSummary('');
    },
    onStatus: openStatusAction,
    onFlag: (session: any) => {
      setFlagSession(session);
      setFlagNote('');
      setFlagError(null);
    },
  };

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-5">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold text-slate-900">Sessions</h1>
        <p className="text-sm text-slate-500">
          Times shown in {describeTimeZone(timeZone)}.{' '}
          <Link to="/profile" className="text-indigo-700 underline underline-offset-2 hover:text-indigo-900">
            Change time zone
          </Link>
        </p>
      </div>

      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
        <input
          type="search"
          placeholder="Search student"
          aria-label="Search students"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setVisible(PAGE_SIZE);
          }}
          className="w-full min-h-11 pl-10 pr-4 bg-white rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-indigo-500 focus:outline-none"
        />
      </div>

      <div role="tablist" aria-label="Session groups" className="flex gap-1 sm:gap-2 border-b border-slate-200">
        {TABS.map((t) => {
          const selected = t.id === activeTab.id;
          return (
            <button
              key={t.id}
              role="tab"
              id={`tab-${t.param}`}
              aria-selected={selected}
              aria-controls="sessions-panel"
              tabIndex={selected ? 0 : -1}
              onClick={() => selectTab(t.param)}
              onKeyDown={(e) => {
                const i = TABS.indexOf(t);
                const next = e.key === 'ArrowRight' ? TABS[(i + 1) % TABS.length] : e.key === 'ArrowLeft' ? TABS[(i - 1 + TABS.length) % TABS.length] : null;
                if (next) {
                  e.preventDefault();
                  selectTab(next.param);
                  document.getElementById(`tab-${next.param}`)?.focus();
                }
              }}
              className={`flex-auto sm:flex-none min-h-11 px-1 sm:px-3 py-1 -mb-px border-b-2 text-[13px] sm:text-sm font-medium whitespace-nowrap flex flex-col sm:flex-row items-center justify-center sm:gap-1.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded-t-lg ${
                selected ? 'border-indigo-600 text-indigo-700' : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {t.label}
              {!loading && !loadError && (
                <span
                  className={`inline-block min-w-5 rounded-full px-1.5 text-xs tabular-nums text-center ${
                    t.id === 'needsNotes' && counts.needsNotes > 0 ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600'
                  }`}
                >
                  {counts[t.id]}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {bannerMessage && (
        <div role="status" className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center justify-between gap-2">
          <div className="flex items-center space-x-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0" />
            <span>{bannerMessage}</span>
          </div>
          <button onClick={() => setBannerMessage(null)} aria-label="Dismiss message" className="w-11 h-11 -m-2 flex items-center justify-center text-emerald-600 hover:text-emerald-800">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {bannerError && (
        <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-center justify-between gap-2">
          <div className="flex items-center space-x-2">
            <AlertCircle className="w-5 h-5 text-rose-600 flex-shrink-0" />
            <span>{bannerError}</span>
          </div>
          <button onClick={() => setBannerError(null)} aria-label="Dismiss error" className="w-11 h-11 -m-2 flex items-center justify-center text-rose-500 hover:text-rose-700">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      <div role="tabpanel" id="sessions-panel" aria-labelledby={`tab-${activeTab.param}`} className="space-y-5">
        {loading ? (
          <div className="space-y-2" aria-busy="true" aria-label="Loading sessions">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-16 rounded-2xl bg-white border border-slate-200 animate-pulse" />
            ))}
          </div>
        ) : loadError ? (
          <div className="p-8 text-center bg-white rounded-2xl border border-rose-200 text-sm space-y-3" role="alert">
            <p className="text-rose-700">{loadError}</p>
            <button
              onClick={() => fetchSessions()}
              className="min-h-11 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm rounded-xl"
            >
              Retry
            </button>
          </div>
        ) : list.length === 0 ? (
          <div className="p-8 text-center text-slate-500 bg-white rounded-2xl border border-slate-200 text-sm space-y-2">
            <p>{search.trim() ? `No ${activeTab.label.toLowerCase()} sessions match "${search.trim()}".` : activeTab.empty}</p>
            {search.trim() && (
              <button onClick={() => setSearch('')} className="min-h-11 px-3 text-indigo-700 font-semibold hover:underline">
                Clear search
              </button>
            )}
          </div>
        ) : (
          <>
            {groups.map((g) => (
              <section key={g.key} aria-label={g.heading}>
                <h2
                  className="sticky z-10 -mx-4 sm:-mx-6 px-4 sm:px-6 py-2 bg-slate-50/95 backdrop-blur text-xs font-semibold text-slate-500"
                  style={{ top: navHeight }}
                >
                  {g.heading}
                </h2>
                <ul className="mt-1 bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
                  {g.items.map((session) => (
                    <SessionRow
                      key={session.id}
                      session={session}
                      nowMs={nowMs}
                      timeZone={timeZone}
                      bucket={activeTab.id}
                      focused={session.id === focusId}
                      {...rowHandlers}
                    />
                  ))}
                </ul>
              </section>
            ))}
            {list.length > shown.length && (
              <div className="text-center">
                <button
                  onClick={() => setVisible((v) => v + PAGE_SIZE)}
                  className="min-h-11 px-5 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Show more ({list.length - shown.length} more)
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Session Note Modal */}
      {activeSessionNote && !confirmingFinal && (
        <Modal labelledBy="note-modal-title" onClose={closeNoteModal}>
            <h3 id="note-modal-title" className="text-lg font-semibold text-slate-900">
              {editingNote ? 'Continue Draft Note' : 'Add Session Note'} ({activeSessionNote.student?.firstName})
            </h3>
            <div>
              <label htmlFor="note-title" className="block text-xs font-semibold text-slate-600 mb-1">
                Note title (optional)
              </label>
              <input
                type="text"
                value={noteTitle}
                onChange={(e) => setNoteTitle(e.target.value)}
                id="note-title"
                autoComplete="off"
                placeholder="e.g. Follow-up on sleep routine"
                className="w-full min-h-11 px-4 py-2 rounded-xl border border-slate-300 text-base focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label htmlFor="note-content" className="block text-xs font-semibold text-slate-600 mb-1">
                Session note
              </label>
              <textarea
                rows={4}
                value={noteContent}
                onChange={(e) => setNoteContent(e.target.value)}
                id="note-content"
                autoComplete="off"
                placeholder="Write clinical observations, key topics discussed, recommendations..."
                className="w-full min-h-11 px-4 py-2 rounded-xl border border-slate-300 text-base focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            {noteError && (
              <p className="text-xs font-medium text-rose-700" role="alert">{noteError}</p>
            )}
            <label className="flex items-center gap-2 min-h-11 text-xs font-medium text-slate-600">
              <input
                type="checkbox"
                checked={isPrivate}
                onChange={(e) => setIsPrivate(e.target.checked)}
                className="w-4 h-4 text-indigo-600 rounded"
              />
              <span>Private note (visible only to counselors)</span>
            </label>
            <p className="text-2xs text-slate-500">
              Drafts can be edited later. A finalised note becomes part of the session record and can no longer be changed.
            </p>
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                onClick={closeNoteModal}
                className="min-h-11 px-4 py-2 text-slate-600 hover:text-slate-800 text-sm font-semibold"
              >
                Cancel
              </button>
              <button
                onClick={() => handleSaveNote(true)}
                disabled={savingNote}
                className="min-h-11 px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-800 rounded-xl text-sm font-semibold disabled:opacity-50"
              >
                {savingNote ? 'Saving...' : 'Save Draft'}
              </button>
              <button
                onClick={requestFinalise}
                disabled={savingNote}
                className="min-h-11 px-5 py-2 bg-indigo-600 text-white rounded-xl text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50"
              >
                {savingNote ? 'Saving...' : editingNote ? 'Finalise Note' : 'Save Final Note'}
              </button>
            </div>
        </Modal>
      )}

      {/* Finalise confirmation: a final note can't be edited afterwards. */}
      {activeSessionNote && confirmingFinal && (
        <Modal labelledBy="finalise-note-title" onClose={() => !savingNote && setConfirmingFinal(false)}>
            <h3 id="finalise-note-title" className="text-lg font-semibold text-slate-900">
              Finalise this note? You can't edit it afterwards.
            </h3>
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                onClick={() => setConfirmingFinal(false)}
                disabled={savingNote}
                className="min-h-11 px-4 py-2 text-slate-600 hover:text-slate-800 text-sm font-semibold"
              >
                Keep editing
              </button>
              <button
                onClick={() => handleSaveNote(false)}
                disabled={savingNote}
                className="min-h-11 px-5 py-2 bg-indigo-600 text-white rounded-xl text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50"
              >
                {savingNote ? 'Saving...' : 'Finalise'}
              </button>
            </div>
        </Modal>
      )}

      {/* Status change confirmation */}
      {statusAction && (
        <Modal labelledBy="status-change-title" onClose={() => !updatingStatus && setStatusAction(null)}>
            <h3 id="status-change-title" className="text-lg font-semibold text-slate-900">
              {STATUS_CHANGE_COPY[statusAction.status].title}
            </h3>
            <p className="text-sm text-slate-600">
              {STATUS_CHANGE_COPY[statusAction.status].body(
                `${statusAction.session.student?.firstName || 'The student'} ${statusAction.session.student?.lastName || ''}`.trim(),
                formatSessionTime(statusAction.session.startTime, timeZone)
              )}
            </p>
            {statusAction.status === 'CANCELLED_BY_COUNSELOR' && (
              <div>
                <label htmlFor="cancel-reason" className="block text-xs font-semibold text-slate-600 mb-1">
                  Reason for the student (optional)
                </label>
                <textarea
                  id="cancel-reason"
                  rows={3}
                  maxLength={500}
                  value={statusReason}
                  onChange={(e) => setStatusReason(e.target.value)}
                  placeholder="e.g. I'm unwell today - please book another slot."
                  className="w-full min-h-11 px-4 py-2 rounded-xl border border-slate-300 text-base focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
              </div>
            )}
            {statusError && (
              <p className="text-xs font-medium text-rose-700" role="alert">{statusError}</p>
            )}
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                onClick={() => setStatusAction(null)}
                disabled={updatingStatus}
                className="min-h-11 px-4 py-2 text-slate-600 hover:text-slate-800 text-sm font-semibold"
              >
                {statusAction.status === 'CANCELLED_BY_COUNSELOR' ? 'Keep Session' : 'Go Back'}
              </button>
              <button
                onClick={handleStatusChange}
                disabled={updatingStatus}
                className={`min-h-11 px-5 py-2 text-white rounded-xl text-sm font-semibold disabled:opacity-50 ${
                  statusAction.status === 'CANCELLED_BY_COUNSELOR'
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : statusAction.status === 'NO_SHOW'
                    ? 'bg-orange-600 hover:bg-orange-700'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {updatingStatus ? 'Updating...' : STATUS_CHANGE_COPY[statusAction.status].confirm}
              </button>
            </div>
        </Modal>
      )}

      {/* Direct Email Modal */}
      {activeMailStudent && (
        <Modal labelledBy="mail-modal-title" onClose={() => setActiveMailStudent(null)}>
            <h3 id="mail-modal-title" className="text-lg font-semibold text-slate-900">
              Email Student: {activeMailStudent.student?.firstName} {activeMailStudent.student?.lastName}
            </h3>
            <div>
              <label htmlFor="mail-subject" className="block text-xs font-semibold text-slate-600 mb-1">
                Subject
              </label>
              <input
                type="text"
                value={mailSubject}
                onChange={(e) => setMailSubject(e.target.value)}
                id="mail-subject"
                autoComplete="off"
                className="w-full min-h-11 px-4 py-2 rounded-xl border border-slate-300 text-base focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div>
              <label htmlFor="mail-message" className="block text-xs font-semibold text-slate-600 mb-1">
                Message
              </label>
              <textarea
                rows={4}
                value={mailMessage}
                onChange={(e) => setMailMessage(e.target.value)}
                id="mail-message"
                autoComplete="off"
                placeholder="Compose email message to student..."
                className="w-full min-h-11 px-4 py-2 rounded-xl border border-slate-300 text-base focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                onClick={() => setActiveMailStudent(null)}
                className="min-h-11 px-4 py-2 text-slate-600 hover:text-slate-800 text-sm font-semibold"
              >
                Cancel
              </button>
              <button
                onClick={handleSendMail}
                disabled={sendingMail}
                className="min-h-11 px-5 py-2 bg-indigo-600 text-white rounded-xl text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50"
              >
                {sendingMail ? 'Sending...' : 'Send Email'}
              </button>
            </div>
        </Modal>
      )}

      {/* Flag for urgent follow-up */}
      {flagSession && (
        <Modal labelledBy="flag-modal-title" onClose={() => !flagging && setFlagSession(null)}>
            <h3 id="flag-modal-title" className="text-lg font-semibold text-slate-900">
              Flag for urgent follow-up ({flagSession.student?.firstName})
            </h3>
            <p className="text-sm text-slate-600">
              This alerts the Wellmindly team, who will follow up. The email to the team carries the session id only, not the student's name or your note; they open the admin console for those.
            </p>
            <p className="text-sm font-semibold text-rose-800">
              If a student may be at risk, follow your safeguarding procedure now. Crisis helplines:{' '}
              <a href="https://wellmindly.com/crisis" target="_blank" rel="noreferrer" className="underline">
                wellmindly.com/crisis
              </a>
            </p>
            <div>
              <label htmlFor="flag-note" className="block text-xs font-semibold text-slate-600 mb-1">
                Note for the team (optional)
              </label>
              <textarea
                id="flag-note"
                rows={3}
                maxLength={1000}
                value={flagNote}
                onChange={(e) => setFlagNote(e.target.value)}
                className="w-full min-h-11 px-4 py-2 rounded-xl border border-slate-300 text-base focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
            {flagError && (
              <p className="text-xs font-medium text-rose-700" role="alert">{flagError}</p>
            )}
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                onClick={() => setFlagSession(null)}
                disabled={flagging}
                className="min-h-11 px-4 py-2 text-slate-600 hover:text-slate-800 text-sm font-semibold"
              >
                Cancel
              </button>
              <button
                onClick={handleFlag}
                disabled={flagging}
                className="min-h-11 px-5 py-2 bg-rose-600 text-white rounded-xl text-sm font-semibold hover:bg-rose-700 disabled:opacity-50"
              >
                {flagging ? 'Flagging...' : 'Flag session'}
              </button>
            </div>
        </Modal>
      )}

      {/* After session: the counselor's own engagement record (not the student's
          feedback), with the risk flag one tap away. It is not rendered while the flag
          dialog is open, but its state is kept, so nothing typed here is lost if the
          flag fails. A recorded flag closes it (see handleFlag). */}
      {activeFeedbackSession && !flagSession && (
        <Modal
          labelledBy="feedback-modal-title"
          onClose={() => !submittingFeedback && setActiveFeedbackSession(null)}
          panelClassName="bg-white rounded-2xl max-w-lg w-full max-h-[92vh] overflow-y-auto p-5 sm:p-6 space-y-4 shadow-lg"
        >
          <h3 id="feedback-modal-title" className="text-lg font-semibold text-slate-900">
            After session: {activeFeedbackSession.student?.firstName}
          </h3>
          <p className="text-xs text-slate-500">
            Your own record of how engaged the student was. Only you and Wellmindly admins see it; the student does not.
            This is separate from the session note, which you write with Write note.
          </p>

          <button
            type="button"
            onClick={() => {
              setFlagSession(activeFeedbackSession);
              setFlagNote('');
              setFlagError(null);
            }}
            className="w-full min-h-11 px-4 inline-flex items-center justify-center gap-2 rounded-xl border border-rose-300 bg-rose-50 text-rose-800 text-sm font-semibold hover:bg-rose-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-rose-500"
          >
            <Flag className="w-4 h-4" aria-hidden="true" />
            Flag a risk concern now
          </button>

          <fieldset aria-describedby={feedbackError ? 'feedback-rating-error' : undefined}>
            <legend className="text-xs font-semibold text-slate-600 mb-1.5">Student engagement (choose one)</legend>
            <div className="grid grid-cols-2 gap-2">
              {ENGAGEMENT_OPTIONS.map((o) => (
                <label
                  key={o.value}
                  className="min-h-11 px-3 py-2 flex items-center gap-2 rounded-xl border border-slate-300 text-sm text-slate-800 cursor-pointer has-[:checked]:border-indigo-600 has-[:checked]:bg-indigo-50 has-[:checked]:font-semibold has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-indigo-500"
                >
                  <input
                    type="radio"
                    name="engagement"
                    value={o.value}
                    checked={feedbackRating === o.value}
                    onChange={() => {
                      setFeedbackRating(o.value);
                      setFeedbackError(null);
                    }}
                    className="w-4 h-4 accent-indigo-600"
                  />
                  <span>{o.label}</span>
                </label>
              ))}
              <label className="col-span-2 min-h-11 px-3 py-2 flex items-center gap-2 rounded-xl border border-rose-300 text-sm text-rose-900 cursor-pointer has-[:checked]:border-rose-600 has-[:checked]:bg-rose-50 has-[:checked]:font-semibold has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-rose-500">
                <input
                  type="radio"
                  name="engagement"
                  value={1}
                  checked={feedbackRating === 1}
                  aria-describedby={feedbackRating === 1 ? 'feedback-risk-guidance' : undefined}
                  onChange={() => {
                    setFeedbackRating(1);
                    setFeedbackError(null);
                  }}
                  className="w-4 h-4 accent-rose-600"
                />
                <span>1 - Risk: needs immediate follow-up</span>
              </label>
            </div>
          </fieldset>
          {feedbackError && (
            <p id="feedback-rating-error" role="alert" className="text-xs font-medium text-rose-700">
              {feedbackError}
            </p>
          )}
          {feedbackRating === 1 && (
            <div
              id="feedback-risk-guidance"
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900 space-y-1"
            >
              <p className="font-semibold">If a student may be at risk, follow your safeguarding procedure now.</p>
              <p>
                Crisis helplines:{' '}
                <a href="https://wellmindly.com/crisis" target="_blank" rel="noreferrer" className="font-semibold underline">
                  wellmindly.com/crisis
                </a>
              </p>
              <p>Saving this rating also alerts the Wellmindly team, who will follow up.</p>
            </div>
          )}
          <textarea
            rows={3}
            value={feedbackSummary}
            onChange={(e) => setFeedbackSummary(e.target.value)}
            aria-label="Engagement note"
            placeholder="Anything worth remembering about how the session went (optional)"
            className="w-full min-h-11 px-4 py-2 rounded-xl border border-slate-300 text-base focus:outline-none focus:ring-2 focus:ring-indigo-500"
          />
          <div className="flex justify-end space-x-3 pt-1">
            <button
              onClick={() => setActiveFeedbackSession(null)}
              disabled={submittingFeedback}
              className="min-h-11 px-4 py-2 text-slate-600 hover:text-slate-800 text-sm font-semibold"
            >
              Cancel
            </button>
            <button
              onClick={handleSubmitFeedback}
              disabled={submittingFeedback}
              className="min-h-11 px-5 py-2 bg-indigo-600 text-white rounded-xl text-sm font-semibold hover:bg-indigo-700 disabled:opacity-50"
            >
              {submittingFeedback ? 'Saving...' : 'Save'}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
};
