import React, { useState } from 'react';
import { Globe } from 'lucide-react';
import { api, apiErrorMessage } from '../api';
import { useAuth } from '../context/AuthContext';
import { suggestedTimeZone } from '../utils/time';

const dismissKey = (userId: string) => `tz-prompt-dismissed:${userId}`;

const wasDismissed = (userId: string): boolean => {
  try {
    return localStorage.getItem(dismissKey(userId)) === '1';
  } catch {
    return false;
  }
};

/**
 * One-time card on the dashboard: the saved zone is UTC (the account default)
 * but the browser is somewhere else. Saves through the profile endpoint, which
 * takes `timezone` on its own; the other profile fields are left untouched.
 */
export const TimeZonePrompt: React.FC = () => {
  const { user, refreshProfile } = useAuth();
  const [dismissed, setDismissed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!user || dismissed || wasDismissed(user.id)) return null;
  const zone = suggestedTimeZone(user.timezone);
  if (!zone) return null;

  const dismiss = () => {
    try {
      localStorage.setItem(dismissKey(user.id), '1');
    } catch {
      // Private mode: the card simply comes back next visit.
    }
    setDismissed(true);
  };

  const accept = async () => {
    setSaving(true);
    setError(null);
    try {
      await api.put('/counselors/me/profile', { timezone: zone });
      await refreshProfile();
      dismiss();
    } catch (err) {
      setError(apiErrorMessage(err, 'Could not save your time zone.'));
    } finally {
      setSaving(false);
    }
  };

  const label = zone.replace(/_/g, ' ');
  return (
    <section
      aria-labelledby="tz-prompt-title"
      className="bg-indigo-50 border border-indigo-100 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4"
    >
      <Globe className="w-5 h-5 text-indigo-600 shrink-0 hidden sm:block" aria-hidden="true" />
      <div className="flex-1 min-w-0">
        <p id="tz-prompt-title" className="text-sm font-semibold text-slate-900">
          Your sessions are shown in UTC. Use {label}?
        </p>
        <p className="text-xs text-slate-600 mt-0.5">
          Your browser is set to {label}. You can change this later on your profile.
        </p>
        {error && (
          <p role="alert" className="text-xs text-rose-700 mt-1">
            {error}
          </p>
        )}
      </div>
      <div className="flex gap-2 shrink-0">
        <button
          type="button"
          onClick={accept}
          disabled={saving}
          className="min-h-11 flex-1 sm:flex-none px-4 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold rounded-xl disabled:opacity-50"
        >
          {saving ? 'Saving...' : `Use ${label}`}
        </button>
        <button
          type="button"
          onClick={dismiss}
          disabled={saving}
          className="min-h-11 flex-1 sm:flex-none px-4 bg-white border border-slate-200 text-slate-700 text-sm font-semibold rounded-xl hover:bg-slate-50 disabled:opacity-50"
        >
          Keep UTC
        </button>
      </div>
    </section>
  );
};
