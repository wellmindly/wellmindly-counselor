import React from 'react';
import { Copy, Plus, Trash2 } from 'lucide-react';
import { copyDayTo, formatMinutes, sameWeek, validateRanges, type Range, type WeekHours } from '../../utils/weeklyHours';

const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const STEP = 30;
const optionValues = (from: number, to: number, current: number): number[] => {
  const values: number[] = [];
  for (let m = from; m <= to; m += STEP) values.push(m);
  // Hours read back from stored UTC rules can sit off the 30-minute grid
  // (a 05:45 offset); keep the current value selectable instead of showing another.
  if (!values.includes(current)) values.push(current);
  return values.sort((a, b) => a - b);
};

const selectClass =
  'min-h-11 w-full px-2 rounded-xl border border-slate-200 bg-white text-sm text-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-50';

interface Props {
  week: WeekHours;
  onChange: (week: WeekHours) => void;
  disabled?: boolean;
}

export const WeeklyHoursEditor: React.FC<Props> = ({ week, onChange, disabled }) => {
  const setDay = (day: number, ranges: Range[]) => onChange(week.map((r, i) => (i === day ? ranges : r)));
  // Most counselors keep the same hours Monday to Friday: one tap instead of
  // editing four more days. Offered once Monday has valid hours that differ.
  const WEEKDAYS = [1, 2, 3, 4, 5];
  const withMondayCopied = copyDayTo(week, 1, WEEKDAYS);
  const canCopyMonday = week[1].length > 0 && validateRanges(week[1]) === null && !sameWeek(withMondayCopied, week);

  return (
    <>
    <ul className="divide-y divide-slate-100">
      {DAY_ORDER.map((day) => {
        const ranges = week[day];
        const on = ranges.length > 0;
        const problem = validateRanges(ranges);
        const name = DAY_NAMES[day];
        const lastEnd = ranges.reduce((max, r) => Math.max(max, r.end), 0);
        return (
          <li key={day} className="py-3 flex flex-col sm:flex-row sm:items-start gap-2 sm:gap-4">
            <div className="flex items-center justify-between sm:w-44 shrink-0 min-h-11">
              <span id={`wh-day-${day}`} className="text-sm font-semibold text-slate-900">{name}</span>
              <button
                type="button"
                role="switch"
                aria-checked={on}
                aria-labelledby={`wh-day-${day}`}
                disabled={disabled}
                onClick={() => setDay(day, on ? [] : [{ start: 9 * 60, end: 17 * 60 }])}
                className="min-h-11 min-w-11 inline-flex items-center justify-end gap-2 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded-xl px-1"
              >
                <span className="text-xs text-slate-500 w-16 text-right sm:hidden">{on ? 'Available' : 'Off'}</span>
                <span
                  aria-hidden="true"
                  className={`relative inline-block w-10 h-6 rounded-full transition-colors ${on ? 'bg-indigo-600' : 'bg-slate-300'}`}
                >
                  <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-4' : ''}`} />
                </span>
              </button>
            </div>

            <div className="flex-1 min-w-0 space-y-2">
              {on ? (
                <>
                  {ranges.map((r, i) => (
                    <div key={i} className="flex items-center gap-2">
                      <label className="sr-only" htmlFor={`wh-${day}-${i}-start`}>{name} block {i + 1} from</label>
                      <select
                        id={`wh-${day}-${i}-start`}
                        className={selectClass}
                        disabled={disabled}
                        value={r.start}
                        onChange={(e) => setDay(day, ranges.map((x, j) => (j === i ? { ...x, start: Number(e.target.value) } : x)))}
                      >
                        {optionValues(0, 24 * 60 - STEP, r.start).map((m) => (
                          <option key={m} value={m}>{formatMinutes(m)}</option>
                        ))}
                      </select>
                      <span className="text-slate-500 text-sm" aria-hidden="true">to</span>
                      <label className="sr-only" htmlFor={`wh-${day}-${i}-end`}>{name} block {i + 1} until</label>
                      <select
                        id={`wh-${day}-${i}-end`}
                        className={selectClass}
                        disabled={disabled}
                        value={r.end}
                        onChange={(e) => setDay(day, ranges.map((x, j) => (j === i ? { ...x, end: Number(e.target.value) } : x)))}
                      >
                        {optionValues(STEP, 24 * 60, r.end).map((m) => (
                          <option key={m} value={m}>{formatMinutes(m)}</option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => setDay(day, ranges.filter((_, j) => j !== i))}
                        aria-label={`Remove ${name} hours ${formatMinutes(r.start)} to ${formatMinutes(r.end)}`}
                        className="w-11 h-11 shrink-0 flex items-center justify-center text-slate-400 hover:text-rose-600 rounded-lg hover:bg-rose-50 disabled:opacity-50"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  ))}
                  {problem && <p role="alert" className="text-xs text-rose-700">{problem}</p>}
                  {lastEnd + 60 <= 24 * 60 && (
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() =>
                        setDay(day, [...ranges, { start: lastEnd, end: Math.min(lastEnd + 120, 24 * 60) }])
                      }
                      className="min-h-11 inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-700 hover:underline disabled:opacity-50"
                    >
                      <Plus className="w-4 h-4" aria-hidden="true" />
                      Add hours<span className="sr-only"> on {name}</span>
                    </button>
                  )}
                </>
              ) : (
                <p className="hidden sm:flex items-center min-h-11 text-sm text-slate-500">Not available</p>
              )}
            </div>
          </li>
        );
      })}
    </ul>
    {canCopyMonday && (
      <button
        type="button"
        disabled={disabled}
        onClick={() => onChange(withMondayCopied)}
        className="mt-1 min-h-11 inline-flex items-center gap-1.5 text-sm font-semibold text-indigo-700 hover:underline disabled:opacity-50"
      >
        <Copy className="w-4 h-4" aria-hidden="true" />
        Use Monday&apos;s hours for Tuesday to Friday
      </button>
    )}
    </>
  );
};
