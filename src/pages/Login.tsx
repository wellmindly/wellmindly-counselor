import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { api, apiErrorMessage, SESSION_EXPIRED_FLAG, SESSION_EXPIRED_MESSAGE } from '../api';
import { Lock, Mail, HeartHandshake, AlertCircle, ArrowLeft, CheckCircle2, KeyRound } from 'lucide-react';
import { usePageTitle } from '../lib/usePageTitle';

export const Login: React.FC = () => {
  usePageTitle('Sign in');
  // /login?mode=forgot opens the reset request directly (from an expired reset link).
  const [searchParams] = useSearchParams();
  const [mode, setMode] = useState<'login' | 'forgot-password'>(() =>
    searchParams.get('mode') === 'forgot' ? 'forgot-password' : 'login'
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  // Set by the API client when a dead token sent us here. Read once on arrival
  // and removed in an effect, so a plain visit to /login never shows it.
  const [expired, setExpired] = useState(() => {
    try {
      return sessionStorage.getItem(SESSION_EXPIRED_FLAG) === '1';
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      sessionStorage.removeItem(SESSION_EXPIRED_FLAG);
    } catch {
      /* nothing to clear */
    }
  }, []);

  // Forgot password state
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotLoading, setForgotLoading] = useState(false);
  const [forgotError, setForgotError] = useState<string | null>(null);
  const [forgotSubmitted, setForgotSubmitted] = useState(false);

  const { login } = useAuth();
  const navigate = useNavigate();

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setExpired(false);
    setLoading(true);

    try {
      const res = await api.post('/counselors/login', { email, password });
      if (res.data.success) {
        login(res.data.data.token, res.data.data.user);
        navigate('/');
      }
    } catch (err: any) {
      // No response means the request never reached the API (offline, server
      // down). Blaming the credentials there sent counselors off to reset a
      // password that was fine.
      // A server fault (5xx) is not the counselor's fault either: say so, never "check credentials".
      const status = err?.response?.status;
      setError(
        !err?.response
          ? 'Could not reach the server. Check your connection and try again.'
          : typeof status === 'number' && status >= 500
            ? 'Sign-in is not available right now. Please try again in a few minutes.'
            : apiErrorMessage(err, 'Login failed. Please check credentials.')
      );
    } finally {
      setLoading(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotError(null);
    setForgotLoading(true);

    try {
      const res = await api.post('/counselors/forgot-password', { email: forgotEmail });
      if (res.data.success) {
        setForgotSubmitted(true);
      }
    } catch (err: any) {
      setForgotError(apiErrorMessage(err, 'Failed to send password reset link. Please check the email entered.'));
    } finally {
      setForgotLoading(false);
    }
  };

  const switchToForgotPassword = () => {
    setForgotEmail(email);
    setForgotError(null);
    setForgotSubmitted(false);
    setMode('forgot-password');
  };

  const switchToLogin = () => {
    setError(null);
    setForgotError(null);
    setForgotSubmitted(false);
    setMode('login');
  };

  return (
    <div className="min-h-screen bg-slate-50 flex items-start justify-center p-4 pt-6 [@media(min-height:700px)]:items-center">
      <div className="max-w-md w-full bg-white rounded-2xl border border-slate-100 p-8 [@media(max-height:699px)]:p-5 transition-all">
        {mode === 'login' ? (
          <>
            <div className="text-center mb-8 [@media(max-height:699px)]:mb-4">
              <div className="w-12 h-12 [@media(max-height:699px)]:hidden bg-plum-50 border border-plum-100 rounded-2xl flex items-center justify-center text-plum-600 mx-auto mb-4">
                <HeartHandshake className="w-7 h-7" />
              </div>
              <h1 className="text-2xl font-semibold text-slate-900">Counselor Portal</h1>
              <p className="text-slate-500 text-sm mt-1 [@media(max-height:699px)]:hidden">Log in to manage your appointments and sessions</p>
            </div>

            {expired && !error && (
              <div role="status" className="mb-6 p-4 rounded-xl bg-amber-50 border border-amber-200 flex items-start space-x-3 text-amber-900 text-sm">
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                <span>{SESSION_EXPIRED_MESSAGE}</span>
              </div>
            )}

            {error && (
              <div className="mb-6 p-4 rounded-xl bg-rose-50 border border-rose-200 flex items-start space-x-3 text-rose-700 text-sm">
                <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleLoginSubmit} className="space-y-5 [@media(max-height:699px)]:space-y-3">
              <div>
                <label htmlFor="login-email" className="block text-sm font-medium text-slate-700 mb-1">Email Address</label>
                <div className="relative">
                  <Mail className="w-5 h-5 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    id="login-email"
                    autoComplete="email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="counselor@wellmindly.com"
                    className="w-full pl-11 pr-4 min-h-12 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent text-base"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label htmlFor="login-password" className="block text-sm font-medium text-slate-700">Password</label>
                  <button
                    type="button"
                    onClick={switchToForgotPassword}
                    className="inline-flex items-center min-h-11 text-sm font-semibold text-indigo-600 hover:text-indigo-700 hover:underline transition-colors"
                  >
                    Forgot Password?
                  </button>
                </div>
                <div className="relative">
                  <Lock className="w-5 h-5 text-slate-400 absolute left-3.5 top-3" />
                  <input
                    id="login-password"
                    autoComplete="current-password"
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-11 pr-4 min-h-12 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent text-base"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-11 py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl transition-all disabled:opacity-50 text-sm cursor-pointer"
              >
                {loading ? 'Signing in...' : 'Sign In to Portal'}
              </button>
            </form>
          </>
        ) : (
          <>
            <div className="mb-6">
              <button
                type="button"
                onClick={switchToLogin}
                className="inline-flex items-center min-h-11 text-xs font-semibold text-slate-500 hover:text-slate-800 transition-colors mb-2 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4 mr-1" />
                Back to Sign In
              </button>
            </div>

            {forgotSubmitted ? (
              <div className="text-center py-4 space-y-4">
                <div className="w-14 h-14 bg-emerald-50 text-emerald-600 rounded-full flex items-center justify-center mx-auto">
                  <CheckCircle2 className="w-8 h-8" />
                </div>
                <h1 className="text-xl font-semibold text-slate-900">Reset Link Sent</h1>
                <p className="text-slate-600 text-sm leading-relaxed">
                  We have sent a password reset link to <strong className="text-slate-800">{forgotEmail}</strong> if it is registered in our system.
                </p>

                <div className="bg-amber-50 border border-amber-200 text-amber-800 text-xs p-3.5 rounded-xl text-left leading-relaxed">
                  Please check your inbox (and spam/junk folder). The link will expire in <strong>60 minutes</strong>.
                </div>

                <div className="pt-2 flex flex-col space-y-2">
                  <button
                    type="button"
                    onClick={switchToLogin}
                    className="w-full min-h-11 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl transition-all text-sm cursor-pointer"
                  >
                    Return to Sign In
                  </button>
                  <button
                    type="button"
                    onClick={handleForgotSubmit}
                    disabled={forgotLoading}
                    className="w-full min-h-11 py-2 bg-transparent hover:bg-slate-100 text-slate-600 font-medium rounded-xl transition-all text-xs cursor-pointer"
                  >
                    {forgotLoading ? 'Resending...' : 'Didn’t receive it? Click to resend'}
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="text-center mb-6">
                  <div className="w-12 h-12 bg-indigo-50 text-indigo-600 rounded-2xl flex items-center justify-center mx-auto mb-3">
                    <KeyRound className="w-6 h-6" />
                  </div>
                  <h1 className="text-xl font-semibold text-slate-900">Forgot Password</h1>
                  <p className="text-slate-500 text-sm mt-1">
                    Enter your counselor email address to receive a secure password reset link.
                  </p>
                </div>

                {forgotError && (
                  <div className="mb-5 p-4 rounded-xl bg-rose-50 border border-rose-200 flex items-start space-x-3 text-rose-700 text-sm">
                    <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
                    <span>{forgotError}</span>
                  </div>
                )}

                <form onSubmit={handleForgotSubmit} className="space-y-4">
                  <div>
                    <label htmlFor="forgot-email" className="block text-sm font-medium text-slate-700 mb-1">Counselor Email</label>
                    <div className="relative">
                      <Mail className="w-5 h-5 text-slate-400 absolute left-3.5 top-3" />
                      <input
                        id="forgot-email"
                        autoComplete="email"
                        type="email"
                        required
                        value={forgotEmail}
                        onChange={(e) => setForgotEmail(e.target.value)}
                        placeholder="counselor@wellmindly.com"
                        className="w-full pl-11 pr-4 min-h-12 py-2.5 rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-transparent text-base"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={forgotLoading}
                    className="w-full min-h-11 py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl transition-all disabled:opacity-50 text-sm cursor-pointer"
                  >
                    {forgotLoading ? 'Sending Reset Link...' : 'Send Reset Link'}
                  </button>

                  <div className="text-center pt-2">
                    <button
                      type="button"
                      onClick={switchToLogin}
                      className="min-h-11 px-2 text-xs font-medium text-slate-500 hover:text-slate-800 transition-colors"
                    >
                      Remember your password? Sign In
                    </button>
                  </div>
                </form>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
};
