import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api, apiErrorMessage, describeError } from '../api';
import { useAuth } from '../context/AuthContext';
import { describeTimeZone, dayKeyInZone, formatClock, formatDate, formatTimeRange, resolveTimeZone } from '../utils/time';
import {
  bookableSlots,
  formatMinutes,
  hasNoHours,
  rulesFromWeek,
  sameWeek,
  validateRanges,
  weekFromRules,
  zoneOffsetMinutes,
  type Rule,
  type WeekHours,
} from '../utils/weeklyHours';
import { isCancelled } from '../utils/sessionState';
import { WeeklyHoursEditor } from '../components/availability/WeeklyHoursEditor';
import { Modal } from '../components/Modal';
import { usePageTitle } from '../lib/usePageTitle';
import { useNow } from '../lib/useNow';
import { syncServerClock } from '../lib/serverClock';
import { ChevronLeft, ChevronRight, Trash2, AlertCircle, CheckCircle2, X } from 'lucide-react';

interface Exception {
  id: string;
  startDate: string;
  endDate: string;
  reason?: string;
  isFullDay: boolean;
}

interface BookedSession {
  id: string;
  status: string;
  startTime: string;
  endTime?: string | null;
  student?: { firstName?: string; lastName?: string };
}

const HOUR_MS = 60 * 60 * 1000;
const card = 'bg-white rounded-2xl border border-slate-200';

const pad = (n: number) => String(n).padStart(2, '0');
const ymdOf = (y: number, m: number, d: number) => `${y}-${pad(m + 1)}-${pad(d)}`;
const parseYmd = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return { y, m: m - 1, d };
};

/** Midnight at the start of a calendar date in the counselor's zone, as an instant. */
const startOfLocalDate = (y: number, m: number, d: number, tz: string) =>
  Date.UTC(y, m, d) - zoneOffsetMinutes(tz, new Date(Date.UTC(y, m, d, 12))) * 60000;

const toRules = (rows: any[] | undefined): Rule[] =>
  (rows || [])
    .filter((r) => r && r.isAvailable !== false)
    .map((r) => ({ dayOfWeek: r.dayOfWeek, startTime: r.startTime, endTime: r.endTime }));

export const Availability: React.FC = () => {
  usePageTitle('Availability');
  const { user, profile, loading: profileLoading, refreshProfile } = useAuth();
  const timeZone = resolveTimeZone(user?.timezone);
  const offset = useMemo(() => zoneOffsetMinutes(timeZone, new Date()), [timeZone]);

  // Weekly hours -----------------------------------------------------------
  const savedRules = useMemo(() => toRules(profile?.availabilities), [profile]);
  const savedWeek = useMemo(() => weekFromRules(savedRules, offset), [savedRules, offset]);
  const [draft, setDraft] = useState<WeekHours | null>(null);
  const [savingWeek, setSavingWeek] = useState(false);
  const [weekMessage, setWeekMessage] = useState<string | null>(null);
  const [weekError, setWeekError] = useState<string | null>(null);

  const week = draft ?? savedWeek;
  const dirty = draft !== null && !sameWeek(draft, savedWeek);
  const weekProblem = week.some((ranges) => validateRanges(ranges) !== null);
  const planned = useMemo(() => rulesFromWeek(week, offset), [week, offset]);

  const saveWeek = async () => {
    if (savingWeek || weekProblem) return;
    setSavingWeek(true);
    setWeekMessage(null);
    setWeekError(null);
    try {
      await api.put('/counselors/me/availability', { availabilities: planned.rules });
      await refreshProfile();
      setDraft(null);
      setWeekMessage(
        planned.dropped.length > 0
          ? `Weekly hours saved, except ${planned.dropped.length === 1 ? '1 hour, which ends' : `${planned.dropped.length} hours, which end`} at midnight UTC and cannot be offered.`
          : 'Weekly hours saved. Students see them straight away.'
      );
    } catch (err) {
      setWeekError(apiErrorMessage(err, 'Could not save your weekly hours. Please try again.'));
    } finally {
      setSavingWeek(false);
    }
  };

  // Sessions and date-specific blocks ------------------------------------
  const [exceptions, setExceptions] = useState<Exception[]>([]);
  const [sessions, setSessions] = useState<BookedSession[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sessionsError, setSessionsError] = useState<string | null>(null);

  const fetchExceptions = useCallback(async () => {
    try {
      const res = await api.get('/counselors/me/exceptions');
      if (res.data.success) setExceptions(res.data.data);
    } catch (err) {
      console.warn('Could not load blocked hours:', describeError(err));
      // Silently swallowing this left every hour reading "Available", so a
      // counselor could believe blocked time was open (or block it twice).
      setError(apiErrorMessage(err, 'Could not load your blocked hours. Refresh before making changes.'));
    }
  }, []);

  useEffect(() => {
    fetchExceptions();
    api
      .get('/counselors/me/sessions')
      .then((res) => {
        syncServerClock(res.data);
        if (res.data.success) setSessions(Array.isArray(res.data.data) ? res.data.data : []);
      })
      .catch((err) => {
        console.warn('Could not load sessions:', describeError(err));
        setSessionsError(apiErrorMessage(err, 'Could not load your sessions, so booked hours are not marked.'));
      });
  }, [fetchExceptions]);

  const activeSessions = useMemo(() => sessions.filter((s) => !isCancelled(s)), [sessions]);

  // Calendar ----------------------------------------------------------------
  // "Today" is on the server's clock (lib/serverClock.ts), so it can move once the sessions list
  // loads. Until the counselor picks a day or another month, the calendar follows it.
  const nowMs = useNow();
  const todayKey = dayKeyInZone(new Date(nowMs), timeZone);
  const [pickedDay, setSelected] = useState<string | null>(null);
  const selected = pickedDay ?? todayKey;
  const sel = parseYmd(selected);
  const [pickedMonth, setMonthRef] = useState<{ y: number; m: number } | null>(null);
  const monthRef = pickedMonth ?? { y: sel.y, m: sel.m };

  const firstWeekday = new Date(Date.UTC(monthRef.y, monthRef.m, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(monthRef.y, monthRef.m + 1, 0)).getUTCDate();
  const monthName = new Date(Date.UTC(monthRef.y, monthRef.m, 1)).toLocaleDateString('en-GB', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric',
  });
  const shiftMonth = (delta: number) => {
    const d = new Date(Date.UTC(monthRef.y, monthRef.m + delta, 1));
    setMonthRef({ y: d.getUTCFullYear(), m: d.getUTCMonth() });
  };

  const bookedDays = useMemo(() => new Set(activeSessions.map((s) => dayKeyInZone(s.startTime, timeZone))), [activeSessions, timeZone]);
  const blockedDays = useMemo(() => {
    const keys = new Set<string>();
    for (const e of exceptions) {
      keys.add(dayKeyInZone(e.startDate, timeZone));
      keys.add(dayKeyInZone(e.endDate, timeZone));
    }
    return keys;
  }, [exceptions, timeZone]);

  const dayStart = startOfLocalDate(sel.y, sel.m, sel.d, timeZone);
  const dayEnd = startOfLocalDate(sel.y, sel.m, sel.d + 1, timeZone);
  const selectedLabel = formatDate(new Date(Date.UTC(sel.y, sel.m, sel.d, 12)), 'UTC');

  // What a student sees for the selected date, in the counselor's zone.
  const daySlots = useMemo(() => {
    return bookableSlots(savedRules, dayStart, dayEnd).map((slot) => {
      const block = exceptions.find((e) => slot.start < new Date(e.endDate).getTime() && slot.end > new Date(e.startDate).getTime());
      const booked = activeSessions.find(
        (s) => slot.start < (s.endTime ? new Date(s.endTime).getTime() : new Date(s.startTime).getTime() + HOUR_MS) && slot.end > new Date(s.startTime).getTime()
      );
      return { ...slot, block, booked, past: slot.start <= nowMs };
    });
  }, [savedRules, dayStart, dayEnd, exceptions, activeSessions, nowMs]);
  const dayHasBooked = daySlots.some((s) => s.booked);

  const [pendingUnblock, setPendingUnblock] = useState<Exception | null>(null);

  const removeException = async (id: string) => {
    setError(null);
    setSaving(true);
    try {
      await api.delete(`/counselors/me/exceptions/${id}`);
      await fetchExceptions();
    } catch (err) {
      setError(apiErrorMessage(err, 'Failed to remove blockout. Please try again.'));
    } finally {
      setSaving(false);
    }
  };

  const toggleBlockHour = async (slot: (typeof daySlots)[number]) => {
    // Each tap is a create/delete round trip; a second tap before the first
    // returned used to create a duplicate block for the same hour.
    if (saving || slot.booked || slot.past) return;
    setError(null);
    const existing = slot.block;
    // An hour can be covered by a longer block (a whole blocked day). Unblocking
    // deletes that whole exception, so ask first instead of silently freeing the day.
    if (existing && (existing.isFullDay || new Date(existing.endDate).getTime() - new Date(existing.startDate).getTime() > HOUR_MS)) {
      setPendingUnblock(existing);
      return;
    }
    setSaving(true);
    try {
      if (existing) {
        await api.delete(`/counselors/me/exceptions/${existing.id}`);
      } else {
        await api.post('/counselors/me/exceptions', {
          startDate: new Date(slot.start).toISOString(),
          endDate: new Date(slot.end).toISOString(),
          reason: `Blocked ${formatClock(new Date(slot.start), timeZone)}`,
        });
      }
      await fetchExceptions();
    } catch (err) {
      setError(apiErrorMessage(err, existing ? 'Failed to unblock hour. Please try again.' : 'Failed to block hour. Please try again.'));
    } finally {
      setSaving(false);
    }
  };

  const blockFullDay = async () => {
    if (saving) return;
    setError(null);
    setSaving(true);
    try {
      await api.post('/counselors/me/exceptions', {
        startDate: new Date(dayStart).toISOString(),
        endDate: new Date(dayEnd - 60000).toISOString(),
        isFullDay: true,
        reason: `Full day blocked (${selectedLabel})`,
      });
      await fetchExceptions();
    } catch (err) {
      setError(apiErrorMessage(err, 'Failed to block full day. Please try again.'));
    } finally {
      setSaving(false);
    }
  };

  // A day with no hours is closed, so a counselor with none is not bookable at all.
  const noHoursNote = profile && hasNoHours(savedRules) && !dirty
    ? 'Students cannot book you yet: every day is closed. Turn on the days you work, set the hours, then save.'
    : null;

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Availability</h1>
        <p className="text-sm text-slate-500 mt-1">
          Times shown in {describeTimeZone(timeZone)}. Sessions are 1 hour.
        </p>
      </div>

      <section aria-labelledby="weekly-title" className={`${card} p-5 sm:p-6`}>
        <h2 id="weekly-title" className="text-base font-semibold text-slate-900">Weekly hours</h2>
        <p className="text-sm text-slate-600 mt-1">
          The hours students can book you each week. Days that are off are closed. Blocking a date below does not change these.
        </p>

        {profileLoading ? (
          <div className="mt-4 space-y-3 animate-pulse" aria-busy="true" aria-label="Loading your weekly hours">
            {[0, 1, 2, 3].map((i) => <div key={i} className="h-11 rounded-xl bg-slate-100" />)}
          </div>
        ) : !profile ? (
          <div role="alert" className="mt-4 p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm">
            Could not load your weekly hours. Refresh the page before making changes.
          </div>
        ) : (
          <>
            {noHoursNote && <p role="status" className="mt-3 text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">{noHoursNote}</p>}
            <div className="mt-2">
              <WeeklyHoursEditor week={week} onChange={setDraft} disabled={savingWeek} />
            </div>

            {planned.dropped.length > 0 && (
              <p role="status" className="mt-3 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">
                {planned.dropped.length === 1 ? 'One hour ends' : `${planned.dropped.length} hours end`} at midnight UTC and cannot be offered:{' '}
                {planned.dropped.map((d) => `${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][d.day]} ${formatMinutes(d.start)}`).join(', ')}.
                {' '}Students will not see {planned.dropped.length === 1 ? 'it' : 'them'}.
              </p>
            )}
            {weekError && <p role="alert" className="mt-3 text-sm text-rose-700">{weekError}</p>}
            {weekMessage && !dirty && (
              <p role="status" className="mt-3 text-sm text-emerald-700 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
                {weekMessage}
              </p>
            )}

            <div className="mt-4 flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2">
              {dirty && (
                <button
                  type="button"
                  onClick={() => { setDraft(null); setWeekMessage(null); setWeekError(null); }}
                  disabled={savingWeek}
                  className="min-h-11 px-4 text-sm font-semibold text-slate-600 hover:text-slate-800 disabled:opacity-50"
                >
                  Discard changes
                </button>
              )}
              <button
                type="button"
                onClick={saveWeek}
                disabled={!dirty || savingWeek || weekProblem}
                className="min-h-11 px-6 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-xl disabled:opacity-50"
              >
                {savingWeek ? 'Saving...' : 'Save weekly hours'}
              </button>
            </div>
          </>
        )}
      </section>

      <section aria-labelledby="dates-title" className={`${card} p-5 sm:p-6 space-y-5`}>
        <div>
          <h2 id="dates-title" className="text-base font-semibold text-slate-900">Block specific dates</h2>
          <p className="text-sm text-slate-600 mt-1">
            Pick a date, then tap an hour to block or unblock it. Booked hours cannot be blocked here.
          </p>
        </div>

        {error && (
          <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-start justify-between gap-2">
            <span className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
              {error}
            </span>
            <button onClick={() => setError(null)} aria-label="Dismiss" className="w-11 h-11 -mr-3 -mt-3 flex items-center justify-center text-rose-500 hover:text-rose-700">
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        )}
        {sessionsError && <p role="alert" className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-3">{sessionsError}</p>}

        <div>
          <div className="flex justify-between items-center">
            <h3 className="font-semibold text-slate-900 text-sm" aria-live="polite">{monthName}</h3>
            <div className="flex gap-1">
              <button onClick={() => shiftMonth(-1)} aria-label="Previous month" className="w-11 h-11 flex items-center justify-center rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600">
                <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              </button>
              <button onClick={() => shiftMonth(1)} aria-label="Next month" className="w-11 h-11 flex items-center justify-center rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-600">
                <ChevronRight className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-2xs font-semibold text-slate-500 mt-2" aria-hidden="true">
            {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => <span key={d}>{d}</span>)}
          </div>
          <div className="grid grid-cols-7 gap-1 mt-1">
            {Array.from({ length: firstWeekday }).map((_, i) => <div key={`b${i}`} />)}
            {Array.from({ length: daysInMonth }).map((_, i) => {
              const dayNum = i + 1;
              const key = ymdOf(monthRef.y, monthRef.m, dayNum);
              const isSelected = key === selected;
              const isToday = key === todayKey;
              const booked = bookedDays.has(key);
              const blocked = blockedDays.has(key);
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSelected(key)}
                  aria-pressed={isSelected}
                  aria-label={`${formatDate(new Date(Date.UTC(monthRef.y, monthRef.m, dayNum, 12)), 'UTC')}${booked ? ', has booked sessions' : ''}${blocked ? ', has blocked hours' : ''}`}
                  className={`min-h-11 rounded-xl text-sm font-medium flex flex-col items-center justify-center gap-0.5 ${
                    isSelected
                      ? 'bg-indigo-600 text-white'
                      : isToday
                      ? 'bg-indigo-50 text-indigo-700 border border-indigo-200'
                      : 'hover:bg-slate-100 text-slate-700'
                  }`}
                >
                  <span>{dayNum}</span>
                  <span className="flex gap-1 h-1.5" aria-hidden="true">
                    {booked && <span className={`w-1.5 h-1.5 rounded-full ${isSelected ? 'bg-white' : 'bg-indigo-500'}`} />}
                    {blocked && <span className={`w-1.5 h-1.5 rounded-full ${isSelected ? 'bg-rose-200' : 'bg-rose-500'}`} />}
                  </span>
                </button>
              );
            })}
          </div>
          <p className="text-2xs text-slate-500 mt-2 flex items-center gap-3">
            <span className="inline-flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-indigo-500" aria-hidden="true" />Booked session</span>
            <span className="inline-flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-rose-500" aria-hidden="true" />Blocked hours</span>
          </p>
        </div>

        <div className="pt-5 border-t border-slate-100 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h3 className="text-base font-semibold text-slate-900">{selectedLabel}</h3>
            <button
              type="button"
              onClick={blockFullDay}
              disabled={saving}
              className="min-h-11 px-4 bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold text-sm rounded-xl border border-rose-200 disabled:opacity-50"
            >
              Block entire day
            </button>
          </div>
          {dayHasBooked && <p className="text-xs text-slate-500">Booked sessions stay booked when you block the day.</p>}

          {daySlots.length === 0 ? (
            <p className="text-sm text-slate-600">You offer no hours on this day. Change your weekly hours above to open it.</p>
          ) : (
            <ul className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {daySlots.map((slot) => {
                const state = slot.booked ? 'Booked' : slot.past ? 'Past' : slot.block ? 'Blocked' : 'Open';
                const name = slot.booked
                  ? `${slot.booked.student?.firstName || ''} ${slot.booked.student?.lastName || ''}`.trim()
                  : '';
                const time = formatClock(new Date(slot.start), timeZone);
                const tone =
                  state === 'Booked'
                    ? 'bg-indigo-50 border-indigo-200 text-indigo-900'
                    : state === 'Blocked'
                    ? 'bg-rose-50 border-rose-200 text-rose-800'
                    : state === 'Past'
                    ? 'bg-slate-50 border-slate-200 text-slate-500'
                    : 'bg-white border-slate-200 hover:border-indigo-400 text-slate-800';
                return (
                  <li key={slot.start}>
                    <button
                      type="button"
                      onClick={() => toggleBlockHour(slot)}
                      disabled={saving || state === 'Booked' || state === 'Past'}
                      aria-pressed={state === 'Blocked'}
                      aria-label={`${time}, ${state}${name ? `, ${name}` : ''}${state === 'Open' ? '. Tap to block' : state === 'Blocked' ? '. Tap to unblock' : ''}`}
                      className={`w-full min-h-14 px-3 py-2 rounded-xl border text-left flex flex-col justify-center disabled:cursor-not-allowed ${tone}`}
                    >
                      <span className="text-sm font-semibold tabular-nums">{time}</span>
                      <span className="text-2xs font-medium truncate">
                        {state}{name ? ` · ${name}` : ''}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {exceptions.length > 0 && (
          <div className="pt-5 border-t border-slate-100 space-y-3">
            <h3 className="font-semibold text-sm text-slate-900">Blocked hours</h3>
            <ul className="space-y-2">
              {exceptions.map((exc) => (
                <li key={exc.id} className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex justify-between items-center gap-2 text-xs text-slate-700">
                  <div className="min-w-0">
                    <strong className="text-slate-900">{exc.reason || 'Blocked window'}</strong>
                    <span className="block text-slate-500 text-2xs break-words">
                      {formatTimeRange(exc.startDate, exc.endDate, timeZone)}
                    </span>
                  </div>
                  <button
                    onClick={() => removeException(exc.id)}
                    disabled={saving}
                    aria-label={`Remove ${exc.reason || 'blocked window'}`}
                    className="w-11 h-11 shrink-0 flex items-center justify-center text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50"
                  >
                    <Trash2 className="w-4 h-4" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {pendingUnblock && (
        <Modal labelledBy="unblock-title" onClose={() => setPendingUnblock(null)}>
          <h3 id="unblock-title" className="text-lg font-semibold text-slate-900">
            Remove this whole block?
          </h3>
          <p className="text-sm text-slate-600">
            This hour is part of &quot;{pendingUnblock.reason || 'a longer block'}&quot;. Removing it frees every hour it
            covers ({formatTimeRange(pendingUnblock.startDate, pendingUnblock.endDate, timeZone)}).
          </p>
          <div className="flex flex-wrap justify-end gap-2 pt-2">
            <button type="button" onClick={() => setPendingUnblock(null)} className="min-h-11 px-4 py-2 text-slate-600 hover:text-slate-800 text-sm font-semibold">
              Keep Block
            </button>
            <button
              type="button"
              onClick={() => {
                const target = pendingUnblock;
                setPendingUnblock(null);
                void removeException(target.id);
              }}
              className="min-h-11 px-5 py-2 text-white rounded-xl text-sm font-semibold bg-rose-600 hover:bg-rose-700"
            >
              Remove Block
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
};
