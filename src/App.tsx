import React from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthProvider, useAuth } from './context/AuthContext';
import { Navbar } from './components/Navbar';
import { Login } from './pages/Login';
import { ResetPassword } from './pages/ResetPassword';
import { SetupProfile } from './pages/SetupProfile';
import { Dashboard } from './pages/Dashboard';
import { Availability } from './pages/Availability';
import { Profile } from './pages/Profile';
import { Sessions } from './pages/Sessions';
import { StudentTimeline } from './pages/StudentTimeline';
import { AnalyticsTracker } from './components/AnalyticsTracker';
import { CookieConsentBanner } from './components/CookieConsentBanner';
import { openConsentPreferences } from './lib/analytics';

/** Public pages (sign-in, reset, invite) get the main landmark the signed-in layout has. */
const PublicPage: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <main id="main" tabIndex={-1} className="focus:outline-none">
    <ErrorBoundary>{children}</ErrorBoundary>
  </main>
);

const ProtectedLayout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { token, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <p className="text-slate-600 font-medium">Loading Counselor Portal...</p>
      </div>
    );
  }

  if (!token) {
    return <Navigate to="/login" replace />;
  }

  return (
    <div className="min-h-screen bg-slate-50 font-sans text-slate-900">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[60] focus:min-h-11 focus:inline-flex focus:items-center focus:px-4 focus:rounded-xl focus:bg-indigo-600 focus:text-white focus:text-sm focus:font-semibold"
      >
        Skip to main content
      </a>
      <Navbar />
      <main id="main" tabIndex={-1} className="pb-6 focus:outline-none">
        <ErrorBoundary key={location.pathname}>{children}</ErrorBoundary>
      </main>
      <footer className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-8 text-center">
        <button
          type="button"
          onClick={openConsentPreferences}
          className="min-h-11 px-3 text-xs font-medium text-slate-500 hover:text-slate-800 underline underline-offset-2"
        >
          Cookie and privacy settings
        </button>
      </footer>
    </div>
  );
};

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <AnalyticsTracker />
        <CookieConsentBanner />
        <Routes>
          <Route path="/login" element={<PublicPage><Login /></PublicPage>} />
          <Route path="/reset-password" element={<PublicPage><ResetPassword /></PublicPage>} />
          <Route path="/setup-profile" element={<PublicPage><SetupProfile /></PublicPage>} />
          <Route
            path="/"
            element={
              <ProtectedLayout>
                <Dashboard />
              </ProtectedLayout>
            }
          />
          <Route
            path="/availability"
            element={
              <ProtectedLayout>
                <Availability />
              </ProtectedLayout>
            }
          />
          <Route
            path="/profile"
            element={
              <ProtectedLayout>
                <Profile />
              </ProtectedLayout>
            }
          />
          <Route
            path="/sessions"
            element={
              <ProtectedLayout>
                <Sessions />
              </ProtectedLayout>
            }
          />
          <Route
            path="/students"
            element={
              <ProtectedLayout>
                <StudentTimeline />
              </ProtectedLayout>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
