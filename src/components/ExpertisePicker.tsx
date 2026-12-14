import React from 'react';
import { ArrowDown, ArrowUp, Check, Tag } from 'lucide-react';
import {
  EXPERTISE_AREAS,
  MAX_EXPERTISE,
  SHOWN_FIRST,
  moveExpertise,
  toggleExpertise,
  type ExpertiseArea,
} from '../utils/expertise';

interface ExpertisePickerProps {
  /** Prefix for element ids, e.g. "profile" or "setup". */
  idPrefix: string;
  areas: readonly ExpertiseArea[];
  value: string[];
  onChange: (keys: string[]) => void;
  error?: string | null;
  /**
   * Attached to the first chosen area's button (or the first area when none is chosen), so a form
   * can move focus here on an error. Unchosen buttons are disabled once the limit is reached.
   */
  firstChipRef?: React.Ref<HTMLButtonElement>;
}

/**
 * Multi-select chips (1 to MAX_EXPERTISE) plus the chosen areas in order, each with Move up /
 * Move down. Students see the first SHOWN_FIRST areas first.
 */
export const ExpertisePicker: React.FC<ExpertisePickerProps> = ({ idPrefix, areas, value, onChange, error, firstChipRef }) => {
  const labelOf = (key: string) => areas.find((a) => a.key === key)?.label ?? EXPERTISE_AREAS.find((a) => a.key === key)?.label ?? key;
  const atMax = value.length >= MAX_EXPERTISE;
  const focusKey = areas.some((a) => a.key === value[0]) ? value[0] : areas[0]?.key;
  const counter =
    value.length > MAX_EXPERTISE
      ? `${value.length} chosen \u2014 the limit is ${MAX_EXPERTISE}. Remove one to save.`
      : value.length === MAX_EXPERTISE
      ? `${value.length} of ${MAX_EXPERTISE} chosen. Remove one to choose another.`
      : `${value.length} of ${MAX_EXPERTISE} chosen.`;
  const hintId = `${idPrefix}-expertise-hint`;
  const errorId = `${idPrefix}-expertise-error`;

  return (
    <fieldset aria-describedby={error ? `${errorId} ${hintId}` : hintId} aria-invalid={error ? true : undefined}>
      <legend className="text-sm font-medium text-slate-700 mb-1 flex items-center gap-2">
        <Tag className="w-4 h-4 text-indigo-600" aria-hidden="true" />
        <span>Areas of expertise</span>
      </legend>
      <p id={hintId} className="text-xs text-slate-500 mb-2">
        Choose 1 to {MAX_EXPERTISE}. Students see your top {SHOWN_FIRST} first; change the order below.
      </p>

      <div className="flex flex-wrap gap-2">
        {areas.map((area) => {
          const chosen = value.includes(area.key);
          const blocked = !chosen && atMax;
          return (
            <button
              key={area.key}
              ref={area.key === focusKey ? firstChipRef : undefined}
              type="button"
              aria-pressed={chosen}
              disabled={blocked}
              onClick={() => onChange(toggleExpertise(value, area.key))}
              className={`min-h-11 inline-flex items-center gap-1.5 px-3 py-2 rounded-full border text-sm font-medium focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-1 ${
                chosen
                  ? 'bg-indigo-600 border-indigo-600 text-white hover:bg-indigo-700'
                  : blocked
                  ? 'bg-slate-50 border-slate-200 text-slate-500 cursor-not-allowed'
                  : 'bg-white border-slate-300 text-slate-700 hover:border-indigo-400'
              }`}
            >
              {chosen && <Check className="w-4 h-4" aria-hidden="true" />}
              {area.label}
            </button>
          );
        })}
      </div>

      <p className="text-xs text-slate-600 mt-2" aria-live="polite">
        {counter}
      </p>

      {error && (
        <p id={errorId} role="alert" className="text-xs font-medium text-rose-700 mt-1">
          {error}
        </p>
      )}

      {value.length > 0 && (
        <div className="mt-3">
          <p id={`${idPrefix}-expertise-order`} className="text-xs font-medium text-slate-700 mb-1">
            Your order
          </p>
          <ol aria-labelledby={`${idPrefix}-expertise-order`} className="space-y-1">
            {value.map((key, index) => {
              const label = labelOf(key);
              const first = index === 0;
              const last = index === value.length - 1;
              return (
                <li key={key} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1">
                  <span className="w-5 text-xs font-semibold text-slate-500 tabular-nums">{index + 1}.</span>
                  <span className="flex-1 min-w-0 text-sm text-slate-800">{label}</span>
                  {index < SHOWN_FIRST && (
                    <span className="hidden sm:inline text-xs font-medium text-indigo-700">Shown first</span>
                  )}
                  {/* aria-disabled, not disabled: the button keeps focus after it moves an area to the end. */}
                  <button
                    type="button"
                    aria-label={`Move ${label} up`}
                    aria-disabled={first || undefined}
                    onClick={() => !first && onChange(moveExpertise(value, index, -1))}
                    className={`min-h-11 min-w-11 inline-flex items-center justify-center rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                      first ? 'text-slate-300 cursor-not-allowed' : 'text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    <ArrowUp className="w-4 h-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Move ${label} down`}
                    aria-disabled={last || undefined}
                    onClick={() => !last && onChange(moveExpertise(value, index, 1))}
                    className={`min-h-11 min-w-11 inline-flex items-center justify-center rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 ${
                      last ? 'text-slate-300 cursor-not-allowed' : 'text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    <ArrowDown className="w-4 h-4" aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </fieldset>
  );
};
