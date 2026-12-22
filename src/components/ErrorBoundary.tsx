import React from 'react';
import { describeError } from '../api';

/**
 * Catches a rendering error so one broken page does not blank the whole portal. Inside the
 * signed-in layout it replaces only the page (the navbar stays), and it resets when the route
 * changes (the layout keys it by path).
 */
export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: unknown) {
    // The error name only: messages and stacks can quote page data.
    console.warn('Page error:', describeError(error));
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="max-w-xl mx-auto px-4 py-16">
        <div role="alert" className="bg-white rounded-2xl border border-slate-200 p-8 space-y-3 text-center">
          <h1 className="text-xl font-semibold text-slate-900">This page did not load properly</h1>
          <p className="text-sm text-slate-600">Nothing you saved has been lost. Reloading the page usually fixes this.</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="min-h-11 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold"
          >
            Reload page
          </button>
        </div>
      </div>
    );
  }
}
