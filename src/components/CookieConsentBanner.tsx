import { useState, useEffect, useRef } from 'react';
import { Shield, Cookie, X, SlidersHorizontal, ExternalLink } from 'lucide-react';
import {
  getConsent,
  saveConsent,
  acceptAllConsent,
  rejectAllConsent,
  type ConsentRecord,
} from '../lib/analytics';
import { Modal } from './Modal';

export function CookieConsentBanner() {
  const [, setConsent] = useState<ConsentRecord | null>(null);
  const [showBanner, setShowBanner] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [analyticsEnabled, setAnalyticsEnabled] = useState(false);
  const bannerRef = useRef<HTMLElement | null>(null);
  const bannerVisible = showBanner && !showModal;

  // The bar is fixed to the bottom, so reserve its height at the foot of the page:
  // the last form action (Sign In) can always be scrolled clear of it.
  useEffect(() => {
    const el = bannerRef.current;
    if (!bannerVisible || !el) return;
    const root = document.documentElement;
    const apply = () => {
      const height = Math.ceil(el.getBoundingClientRect().height);
      document.body.style.paddingBottom = `${height + 24}px`;
      // Anything that pops open near the foot of the page (the row "..." menu)
      // reads this to stay clear of the bar, and scrollIntoView honours the padding.
      root.style.setProperty('--bottom-obstruction', `${height + 24}px`);
      root.style.scrollPaddingBottom = `${height + 24}px`;
    };
    apply();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(apply) : null;
    ro?.observe(el);
    return () => {
      ro?.disconnect();
      document.body.style.paddingBottom = '';
      root.style.removeProperty('--bottom-obstruction');
      root.style.scrollPaddingBottom = '';
    };
  }, [bannerVisible]);

  useEffect(() => {
    const existing = getConsent();
    if (existing) {
      setConsent(existing);
      setAnalyticsEnabled(existing.categories.analytics);
      setShowBanner(false);
    } else {
      setShowBanner(true);
    }

    const handleOpenPreferences = () => {
      const current = getConsent();
      if (current) {
        setAnalyticsEnabled(current.categories.analytics);
      } else {
        setAnalyticsEnabled(false);
      }
      setShowModal(true);
    };

    window.addEventListener('wellmindly_open_consent_preferences', handleOpenPreferences);
    return () => {
      window.removeEventListener('wellmindly_open_consent_preferences', handleOpenPreferences);
    };
  }, []);

  const handleAcceptAll = () => {
    const rec = acceptAllConsent();
    setConsent(rec);
    setShowBanner(false);
    setShowModal(false);
  };

  const handleRejectAll = () => {
    const rec = rejectAllConsent();
    setConsent(rec);
    setShowBanner(false);
    setShowModal(false);
  };

  const handleSavePreferences = () => {
    const rec = saveConsent('customized', {
      analytics: analyticsEnabled,
      marketing: false,
    });
    setConsent(rec);
    setShowBanner(false);
    setShowModal(false);
  };

  return (
    <>
      {bannerVisible && (
        <aside
          ref={bannerRef}
          role="region"
          aria-label="Cookie and Privacy Consent"
          className="fixed bottom-[calc(0.75rem+env(safe-area-inset-bottom))] left-3 right-3 z-50 mx-auto max-w-4xl sm:bottom-4 sm:left-4 sm:right-4"
        >
          {/* Compact on phones: it used to cover half the screen and the Sign In
              button. The full wording is shown from the sm breakpoint up. */}
          <div className="rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-sm backdrop-blur-md sm:p-5">
            <div className="flex flex-col gap-2 sm:gap-3 md:flex-row md:items-center md:justify-between md:gap-6">
              <div className="flex items-start gap-3.5">
                <div className="mt-0.5 hidden h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 sm:flex">
                  <Cookie className="h-5 w-5" aria-hidden="true" />
                </div>
                <div className="sm:space-y-1">
                  <h2 className="sr-only text-sm font-semibold text-slate-900 sm:not-sr-only">
                    Counselor Portal &bull; Privacy &amp; Telemetry
                  </h2>
                  <p className="text-xs leading-relaxed text-slate-600 max-w-2xl">
                    <span className="sm:hidden">Cookies keep you signed in. Analytics is optional.</span>
                    <span className="hidden sm:inline">
                      WellMindly uses strictly necessary cookies for secure clinical authentication. With your permission, aggregate telemetry helps us improve portal stability and schedule workflows. We never record student clinical timelines or consultation notes.
                    </span>
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-1.5 sm:gap-2 md:flex md:shrink-0 md:items-center">
                <button
                  type="button"
                  onClick={() => setShowModal(true)}
                  className="min-h-11 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 cursor-pointer sm:border sm:border-slate-200 sm:bg-white"
                >
                  <span className="flex items-center justify-center gap-1.5">
                    <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                    Options
                  </span>
                </button>
                <button
                  type="button"
                  onClick={handleRejectAll}
                  className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 cursor-pointer"
                >
                  Essentials<span className="sr-only"> only, reject optional analytics</span>
                </button>
                <button
                  type="button"
                  onClick={handleAcceptAll}
                  className="min-h-11 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 transition hover:bg-slate-50 cursor-pointer"
                >
                  Accept all
                </button>
              </div>
            </div>
          </div>
        </aside>
      )}

      {showModal && (
        <Modal
          labelledBy="counselor-cookie-modal-title"
          onClose={() => setShowModal(false)}
          overlayClassName="bg-slate-900/60 backdrop-blur-sm"
          panelClassName="w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-lg"
        >
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div className="flex items-center gap-2.5">
                <Shield className="h-5 w-5 text-indigo-600" />
                <h3 id="counselor-cookie-modal-title" className="text-base font-semibold text-slate-900">
                  Counselor Portal Privacy Choices
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                aria-label="Close preferences"
                className="w-11 h-11 flex items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-4 py-4 text-xs">
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-900">Strictly Necessary Cookies</span>
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-2xs font-semibold text-emerald-800">
                    Always Active
                  </span>
                </div>
                <p className="mt-1 text-slate-600">
                  Required for clinical credentials, authenticated JWT persistence, and route protection.
                </p>
              </div>

              <div className="rounded-xl border border-slate-200/80 bg-slate-50/60 p-4">
                <div className="flex items-center justify-between">
                  <div>
                    <span className="font-semibold text-slate-900">Analytics (GA4 & Clarity)</span>
                    <p className="mt-0.5 text-slate-600">
                      Anonymous aggregate metrics for dashboard navigation and calendar availability workflows.
                    </p>
                  </div>
                  <label className="relative ml-4 inline-flex cursor-pointer items-center">
                    <input
                      type="checkbox"
                      checked={analyticsEnabled}
                      onChange={(e) => setAnalyticsEnabled(e.target.checked)}
                      className="sr-only peer"
                      aria-label="Enable analytics cookies"
                    />
                    <div className="w-10 h-6 bg-slate-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-slate-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-indigo-600"></div>
                  </label>
                </div>
                <div className="mt-2 text-2xs text-slate-500 border-t border-slate-200/60 pt-2">
                  ✓ Clinical notes masked &bull; ✓ Student history excluded from session recordings
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
              <a
                href="https://wellmindly.com/privacy"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-2xs font-medium text-indigo-600 hover:underline"
              >
                Privacy Notice <ExternalLink className="h-3 w-3" />
              </a>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleRejectAll}
                  className="min-h-11 rounded-xl border border-slate-200 px-3.5 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 cursor-pointer"
                >
                  Reject Optional
                </button>
                <button
                  type="button"
                  onClick={handleSavePreferences}
                  className="min-h-11 rounded-xl bg-indigo-600 px-4 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-700 cursor-pointer"
                >
                  Save Choices
                </button>
              </div>
            </div>
        </Modal>
      )}
    </>
  );
}
