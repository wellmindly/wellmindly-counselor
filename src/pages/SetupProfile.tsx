import React, { useState, useEffect, useRef, useCallback } from 'react';
import { isAxiosError } from 'axios';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { api, apiErrorMessage, describeError, resolveAvatarUrl } from '../api';
import {
  AVATAR_ACCEPT,
  AVATAR_MAX_UPLOAD_BYTES,
  avatarFileError,
  base64ByteLength,
  compressImageForUpload,
} from '../utils/imageCompressor';
import { detectBrowserTimeZone, timezoneOptionsFor } from '../utils/time';
import { HeartHandshake, AlertCircle, Camera, Upload, User as UserIcon } from 'lucide-react';
import { usePageTitle } from '../lib/usePageTitle';
import { ExpertisePicker } from '../components/ExpertisePicker';
import { useExpertiseAreas } from '../lib/useExpertiseAreas';
import { expertiseError } from '../utils/expertise';

export const SetupProfile: React.FC = () => {
  usePageTitle('Set up your profile');
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');
  const navigate = useNavigate();
  const { login } = useAuth();

  const [inviteData, setInviteData] = useState<{ email: string; firstName: string; lastName: string } | null>(null);
  const [password, setPassword] = useState('');
  // Credentials and areas of expertise are shown to students, so they start empty:
  // a pre-filled example would be published as this counselor's own if left as is.
  const [credentials, setCredentials] = useState('');
  const [credentialsError, setCredentialsError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  // verify-invite never answered (offline, server down): a retry may work, so
  // this is not the same as a link the server rejected.
  const [inviteCheckFailed, setInviteCheckFailed] = useState(false);
  const credentialsRef = useRef<HTMLInputElement>(null);
  const expertiseAreas = useExpertiseAreas();
  const [expertise, setExpertise] = useState<string[]>([]);
  const [expertiseProblem, setExpertiseProblem] = useState<string | null>(null);
  const firstExpertiseRef = useRef<HTMLButtonElement>(null);
  const [bio, setBio] = useState('');
  const [phone, setPhone] = useState('');
  const [timezone, setTimezone] = useState(detectBrowserTimeZone);
  const [avatarUrl, setAvatarUrl] = useState('');
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [avatarLoadFailed, setAvatarLoadFailed] = useState(false);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const verifyInvite = useCallback(() => {
    if (!token) {
      setError('This link is missing its invite code. Open the link in your invite email again.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    setInviteCheckFailed(false);
    api
      .post('/counselors/verify-invite', { token })
      .then((res) => {
        if (res.data.success) {
          setInviteData(res.data.data);
          // Use the credentials from the invitation when the API sends them
          // (verify-invite does not today); never invent any.
          const invited = res.data.data?.credentials;
          if (typeof invited === 'string' && invited.trim()) setCredentials(invited.trim());
        }
      })
      .catch((err) => {
        // No answer, the server (or a gateway) failed, or the rate limiter said
        // wait (429): a retry may work. Any other 4xx means the link was rejected.
        const status: number | undefined = err?.response?.status;
        if (!status || status >= 500 || status === 429) {
          setInviteCheckFailed(true);
          setError(
            status === 429
              ? 'Too many attempts right now. Wait a minute, then try again.'
              : 'Check your connection and try again.'
          );
          return;
        }
        setError(apiErrorMessage(err, 'This invite link is not valid or has expired. Ask the WellMindly team for a new one.'));
      })
      .finally(() => setLoading(false));
  }, [token]);

  useEffect(() => {
    verifyInvite();
  }, [verifyInvite]);

  // After Try again the button that had focus is gone, so focus would drop to
  // <body>. Move it to the heading of whatever screen came back (another
  // failure, a rejected link, or the form), so the result is read out.
  const headingRef = useRef<HTMLHeadingElement>(null);
  const retriedRef = useRef(false);
  const retryInviteCheck = () => {
    retriedRef.current = true;
    verifyInvite();
  };
  useEffect(() => {
    if (loading || !retriedRef.current) return;
    retriedRef.current = false;
    headingRef.current?.focus();
  }, [loading]);

  const handleAvatarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Reject on the client what the server will reject anyway (SVG, PDF, HEIC...),
    // and clear the input so picking the same file again still fires onChange.
    const fileError = avatarFileError(file);
    if (fileError) {
      setError(fileError);
      e.target.value = '';
      return;
    }

    setUploadingAvatar(true);
    setError(null);
    setAvatarLoadFailed(false);

    try {
      // Compress and downscale on client before upload to prevent Nginx 413 (Content Too Large)
      const compressed = await compressImageForUpload(file, 800, 0.85);
      if (base64ByteLength(compressed.base64Data) > AVATAR_MAX_UPLOAD_BYTES) {
        throw new Error('Image is too large to upload (maximum 5 MB after resizing).');
      }

      const res = await api.post('/counselors/setup-upload', {
        token,
        fileName: compressed.fileName,
        mimeType: compressed.mimeType,
        base64Data: compressed.base64Data,
        folder: 'avatars',
      });

      const s3Url = res.data?.data?.url || res.data?.url;
      if (s3Url) {
        setAvatarUrl(s3Url);
        setAvatarLoadFailed(false);
      }
    } catch (err: any) {
      console.warn('Photo upload failed:', describeError(err));
      setError(
        isAxiosError(err)
          ? apiErrorMessage(err, 'Could not upload the photo. Please try another one.')
          : (err instanceof Error && err.message) || 'Could not upload the photo. Please try another one.'
      );
    } finally {
      setUploadingAvatar(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    // The form is noValidate, so these checks are the only ones: each message
    // sits next to its field (role="alert"), and focus moves to the first problem.
    // The server rejects a password under 8 characters, empty credentials and
    // anything but 1 to 6 areas of expertise (400).
    const pwError = !password
      ? 'Enter a password.'
      : password.length < 8
      ? 'Password must be at least 8 characters long.'
      : null;
    const credError = credentials.trim() ? null : 'Enter your credentials.';
    const areaError = expertiseError(expertise);
    setPasswordError(pwError);
    setCredentialsError(credError);
    setExpertiseProblem(areaError);
    if (pwError) {
      passwordRef.current?.focus();
      return;
    }
    if (credError) {
      credentialsRef.current?.focus();
      return;
    }
    if (areaError) {
      firstExpertiseRef.current?.focus();
      return;
    }
    setSubmitting(true);

    try {
      const res = await api.post('/counselors/setup-profile', {
        token,
        password,
        credentials: credentials.trim(),
        expertise,
        bio,
        phone,
        timezone,
        avatarUrl: avatarUrl || undefined,
      });

      if (res.data.success) {
        login(res.data.data.token, res.data.data.user);
        navigate('/');
      }
    } catch (err: any) {
      setError(apiErrorMessage(err, 'Could not finish setting up your profile. Please try again.'));
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <p role="status" className="text-slate-600">Checking your invite link...</p>
      </div>
    );
  }

  if (error && !inviteData) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-start justify-center p-4 pt-6 [@media(min-height:700px)]:items-center">
        <div className="max-w-md w-full bg-white rounded-2xl p-8 text-center shadow-lg border border-slate-100">
          <AlertCircle className="w-12 h-12 text-rose-500 mx-auto mb-4" aria-hidden="true" />
          <h1 ref={headingRef} tabIndex={-1} className="text-xl font-semibold text-slate-900 mb-2 focus:outline-none">
            {inviteCheckFailed ? 'Could not check your invite' : 'This invite link does not work'}
          </h1>
          <p role="alert" className="text-slate-600 text-sm">{error}</p>
          {inviteCheckFailed && (
            <button
              type="button"
              onClick={retryInviteCheck}
              className="mt-5 min-h-11 px-5 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
            >
              Try again
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 py-12 px-4 flex items-center justify-center">
      <div className="max-w-xl w-full bg-white rounded-2xl border border-slate-100 p-8">
        <div className="text-center mb-8">
          <div className="w-12 h-12 bg-plum-50 border border-plum-100 rounded-2xl flex items-center justify-center text-plum-600 mx-auto mb-4">
            <HeartHandshake className="w-7 h-7" aria-hidden="true" />
          </div>
          <h1 ref={headingRef} tabIndex={-1} className="text-2xl font-semibold text-slate-900 focus:outline-none">Set up your profile</h1>
          <p className="text-slate-500 text-sm mt-1">Welcome, {inviteData?.firstName}! Add your details to finish setting up.</p>
        </div>

        {error && (
          <div role="alert" className="mb-6 p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-5">
          <div>
            <label htmlFor="setup-email" className="block text-sm font-medium text-slate-700 mb-1">Sign-in email</label>
            <input
              id="setup-email"
              autoComplete="email"
              type="text"
              disabled
              value={inviteData?.email || ''}
              className="w-full min-h-11 px-4 py-2.5 rounded-xl border border-slate-300 bg-slate-50 text-slate-500 text-base"
            />
          </div>

          <div>
            <label htmlFor="setup-password" className="block text-sm font-medium text-slate-700 mb-1">Choose a password</label>
            <input
              id="setup-password"
              type="password"
              required
              minLength={8}
              ref={passwordRef}
              autoComplete="new-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value);
                if (passwordError) setPasswordError(null);
              }}
              placeholder="Minimum 8 characters"
              aria-invalid={passwordError ? true : undefined}
              aria-describedby={passwordError ? 'setup-password-error setup-password-hint' : 'setup-password-hint'}
              className={`w-full min-h-11 px-4 py-2.5 rounded-xl border focus:ring-2 focus:ring-indigo-500 focus:outline-none text-base ${
                passwordError ? 'border-rose-400' : 'border-slate-300'
              }`}
            />
            {passwordError && (
              <p id="setup-password-error" role="alert" className="text-xs font-medium text-rose-700 mt-1">
                {passwordError}
              </p>
            )}
            <p id="setup-password-hint" className="text-xs text-slate-500 mt-1">
              At least 8 characters.
            </p>
          </div>

          <div>
            <label htmlFor="setup-credentials" className="block text-sm font-medium text-slate-700 mb-1">Credentials</label>
            <input
              id="setup-credentials"
              autoComplete="organization-title"
              type="text"
              required
              ref={credentialsRef}
              value={credentials}
              onChange={(e) => {
                setCredentials(e.target.value);
                if (credentialsError) setCredentialsError(null);
              }}
              placeholder="e.g. Licensed Clinical Social Worker (LCSW)"
              aria-invalid={credentialsError ? true : undefined}
              aria-describedby={credentialsError ? 'setup-credentials-error setup-credentials-hint' : 'setup-credentials-hint'}
              className={`w-full min-h-11 px-4 py-2.5 rounded-xl border focus:ring-2 focus:ring-indigo-500 focus:outline-none text-base ${
                credentialsError ? 'border-rose-400' : 'border-slate-300'
              }`}
            />
            {credentialsError && (
              <p id="setup-credentials-error" role="alert" className="text-xs font-medium text-rose-700 mt-1">
                {credentialsError}
              </p>
            )}
            <p id="setup-credentials-hint" className="text-xs text-slate-500 mt-1">
              Shown to students. Enter only qualifications you hold.
            </p>
          </div>

          <div>
            <ExpertisePicker
              idPrefix="setup"
              areas={expertiseAreas}
              value={expertise}
              onChange={(keys) => {
                setExpertise(keys);
                if (expertiseProblem) setExpertiseProblem(null);
              }}
              error={expertiseProblem}
              firstChipRef={firstExpertiseRef}
            />
          </div>

          <div>
            <label htmlFor="setup-phone" className="block text-sm font-medium text-slate-700 mb-1">Phone</label>
            <input
              id="setup-phone"
              autoComplete="tel"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+1 555-0199"
              className="w-full min-h-11 px-4 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-indigo-500 focus:outline-none text-base"
            />
          </div>

          <div>
            <label htmlFor="setup-timezone" className="block text-sm font-medium text-slate-700 mb-1">Time zone</label>
            <select
              id="setup-timezone"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="w-full min-h-11 px-4 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-indigo-500 focus:outline-none text-base"
            >
              {timezoneOptionsFor(timezone).map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            <p className="text-xs text-slate-500 mt-1">
              Session times in this portal use this zone. We picked the one your browser reports; change it if you work from elsewhere.
            </p>
          </div>

          <div>
            <p className="block text-sm font-semibold text-slate-800 mb-2 flex items-center space-x-2">
              <Camera className="w-4 h-4 text-indigo-600" aria-hidden="true" />
              <span>Photo (optional)</span>
            </p>

            <div className="flex items-center space-x-4 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
              <div className="relative w-16 h-16 rounded-full border-2 border-indigo-200 overflow-hidden bg-indigo-50 flex items-center justify-center shrink-0">
                {avatarUrl && !avatarLoadFailed ? (
                  <img
                    src={resolveAvatarUrl(avatarUrl)}
                    alt="Counselor Profile"
                    className="w-full h-full object-cover"
                    onError={() => setAvatarLoadFailed(true)}
                  />
                ) : (
                  <UserIcon className="w-7 h-7 text-indigo-400" aria-hidden="true" />
                )}
                {uploadingAvatar && (
                  <div className="absolute inset-0 bg-slate-900/60 flex items-center justify-center">
                    <span className="text-2xs text-white font-semibold animate-pulse">Uploading...</span>
                  </div>
                )}
              </div>

              <div className="flex-1 space-y-1.5">
                <div className="flex items-center space-x-2">
                  <label
                    htmlFor="setup-avatar-upload"
                    className="cursor-pointer min-h-11 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-medium text-xs rounded-lg transition-all flex items-center space-x-1.5"
                  >
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{uploadingAvatar ? 'Uploading...' : 'Upload photo'}</span>
                  </label>
                  <input
                    id="setup-avatar-upload"
                    type="file"
                    accept={AVATAR_ACCEPT}
                    onChange={handleAvatarFileChange}
                    className="hidden"
                  />
                  {avatarUrl && (
                    <button
                      type="button"
                      onClick={() => setAvatarUrl('')}
                      className="min-h-11 px-2.5 py-1.5 text-slate-500 hover:text-red-600 font-medium text-xs rounded-lg border border-slate-200 hover:border-red-200 transition-all"
                    >
                      Remove
                    </button>
                  )}
                </div>
                <p className="text-2xs text-slate-500">
                  JPG, PNG, WebP or GIF, up to 15 MB (resized automatically).
                </p>
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="setup-bio" className="block text-sm font-medium text-slate-700 mb-1">About you</label>
            <textarea
              id="setup-bio"
              rows={3}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="A short introduction students will see"
              className="w-full min-h-11 px-4 py-2.5 rounded-xl border border-slate-300 focus:ring-2 focus:ring-indigo-500 focus:outline-none text-base"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-11 py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl transition-all text-sm disabled:opacity-50"
          >
            {submitting ? 'Saving...' : 'Finish and sign in'}
          </button>
        </form>
      </div>
    </div>
  );
};
