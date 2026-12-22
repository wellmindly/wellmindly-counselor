import React, { useState, useEffect, useRef } from 'react';
import { isAxiosError } from 'axios';
import { useAuth } from '../context/AuthContext';
import { api, apiErrorMessage, describeError, resolveAvatarUrl } from '../api';
import {
  AVATAR_ACCEPT,
  AVATAR_MAX_UPLOAD_BYTES,
  avatarFileError,
  base64ByteLength,
  compressImageForUpload,
} from '../utils/imageCompressor';
import { canonicalTimeZone, timezoneOptionsFor } from '../utils/time';
import { User as UserIcon, Save, CheckCircle2, AlertCircle, Globe, Phone, Award, Lock, Mail, ShieldAlert, Upload, Camera } from 'lucide-react';
import { usePageTitle } from '../lib/usePageTitle';
import { ExpertisePicker } from '../components/ExpertisePicker';
import { useExpertiseAreas } from '../lib/useExpertiseAreas';
import { expertiseError, initialExpertiseKeys } from '../utils/expertise';

export const Profile: React.FC = () => {
  usePageTitle('Profile');
  const { user, profile, refreshProfile, loading: profileLoading, profileError: profileLoadFailed } = useAuth();
  const [retrying, setRetrying] = useState(false);
  // What the form was filled with, so a save sends only what the counselor changed (never
  // empty fields over a saved profile).
  const loadedRef = useRef<{ credentials: string; expertise: string[]; bio: string; phone: string; avatarUrl: string; timezone: string } | null>(null);

  const [credentials, setCredentials] = useState('');
  const expertiseAreas = useExpertiseAreas();
  const [expertise, setExpertise] = useState<string[]>([]);
  const [expertiseProblem, setExpertiseProblem] = useState<string | null>(null);
  const firstExpertiseRef = useRef<HTMLButtonElement>(null);
  const [bio, setBio] = useState('');
  const [phone, setPhone] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [avatarLoadFailed, setAvatarLoadFailed] = useState(false);
  const [timezone, setTimezone] = useState('UTC');

  const [saving, setSaving] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  // Account settings states
  const [email, setEmail] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [accountSaving, setAccountSaving] = useState(false);
  const [accountMessage, setAccountMessage] = useState<string | null>(null);
  const [accountError, setAccountError] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      const loaded = {
        credentials: profile.credentials || '',
        // Saved free text that matches no area is left out; the counselor picks again.
        expertise: initialExpertiseKeys(profile),
        bio: profile.bio || '',
        phone: profile.phone || '',
        avatarUrl: profile.avatarUrl || '',
        timezone: canonicalTimeZone(profile.user?.timezone),
      };
      loadedRef.current = loaded;
      setCredentials(loaded.credentials);
      setExpertise(loaded.expertise);
      setBio(loaded.bio);
      setPhone(loaded.phone);
      setAvatarUrl(loaded.avatarUrl);
      setTimezone(loaded.timezone);
    }
    if (user?.email) {
      setEmail(user.email);
    }
  }, [profile, user]);

  useEffect(() => {
    setAvatarLoadFailed(false);
  }, [avatarUrl]);

  const handleAvatarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Reject on the client what the server will reject anyway (SVG, PDF, HEIC...),
    // and clear the input so picking the same file again still fires onChange.
    const fileError = avatarFileError(file);
    if (fileError) {
      setProfileError(fileError);
      e.target.value = '';
      return;
    }

    setUploadingAvatar(true);
    setMessage(null);
    setProfileError(null);
    setAvatarLoadFailed(false);

    try {
      // Compress and downscale on client before upload to prevent Nginx 413 (Content Too Large)
      const compressed = await compressImageForUpload(file, 800, 0.85);
      if (base64ByteLength(compressed.base64Data) > AVATAR_MAX_UPLOAD_BYTES) {
        throw new Error('Image is too large to upload (maximum 5 MB after resizing).');
      }

      const res = await api.post('/counselors/me/upload', {
        fileName: compressed.fileName,
        mimeType: compressed.mimeType,
        base64Data: compressed.base64Data,
        folder: 'avatars',
      });

      const s3Url = res.data?.data?.url || res.data?.url;
      if (s3Url) {
        setAvatarUrl(s3Url);
        setAvatarLoadFailed(false);
        setMessage('Photo updated.');
        setProfileError(null);
        await refreshProfile();
      }
    } catch (err: any) {
      console.warn('Photo upload failed:', describeError(err));
      // Server message first ("Only PNG, JPEG, WebP or GIF images can be uploaded",
      // "Image is too large (maximum 5 MB)"), then our own pre-upload checks.
      setProfileError(
        isAxiosError(err)
          ? apiErrorMessage(err, 'Could not upload the photo. Please try another one.')
          : (err instanceof Error && err.message) || 'Could not upload the photo. Please try another one.'
      );
      setMessage(null);
    } finally {
      setUploadingAvatar(false);
      e.target.value = '';
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setProfileError(null);
    const problem = expertiseError(expertise);
    setExpertiseProblem(problem);
    if (problem) {
      firstExpertiseRef.current?.focus();
      return;
    }
    const loaded = loadedRef.current;
    if (!profile || !loaded) {
      // Never save over a profile that did not load: the form would be empty.
      setProfileError('Your profile has not loaded, so nothing was saved. Try again in a moment.');
      return;
    }
    const changes: Record<string, unknown> = {};
    if (credentials !== loaded.credentials) changes.credentials = credentials;
    if (expertise.join('|') !== loaded.expertise.join('|')) changes.expertise = expertise;
    if (bio !== loaded.bio) changes.bio = bio;
    if (phone !== loaded.phone) changes.phone = phone;
    if (avatarUrl !== loaded.avatarUrl) changes.avatarUrl = avatarUrl;
    if (timezone !== loaded.timezone) changes.timezone = timezone;
    if (Object.keys(changes).length === 0) {
      setMessage('Nothing to save: your profile is unchanged.');
      return;
    }
    setSaving(true);

    try {
      const res = await api.put('/counselors/me/profile', changes);

      if (res.data.success) {
        setMessage('Profile saved.');
        setProfileError(null);
        refreshProfile();
      }
    } catch (err: any) {
      setProfileError(apiErrorMessage(err, 'Could not save your profile. Please try again.'));
      setMessage(null);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setAccountSaving(true);
    setAccountMessage(null);
    setAccountError(null);

    if (newPassword && newPassword !== confirmPassword) {
      setAccountError('New passwords do not match.');
      setAccountSaving(false);
      return;
    }

    if (newPassword && newPassword.length < 8) {
      setAccountError('New password must be at least 8 characters long.');
      setAccountSaving(false);
      return;
    }

    try {
      const payload: any = {};
      if (email && email.trim().toLowerCase() !== user?.email.toLowerCase()) {
        payload.email = email.trim();
      }
      if (newPassword) {
        payload.newPassword = newPassword;
      }

      if (Object.keys(payload).length === 0) {
        setAccountError('Nothing to save: your email and password are unchanged.');
        setAccountSaving(false);
        return;
      }

      // The API needs the current password for an email change as well as a
      // password change.
      if (!currentPassword) {
        setAccountError('Enter your current password to change your email or password.');
        setAccountSaving(false);
        return;
      }
      payload.currentPassword = currentPassword;

      const res = await api.put('/counselors/me/account', payload);

      if (res.data.success) {
        setAccountMessage('Sign-in details saved.');
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
        refreshProfile();
      }
    } catch (err: any) {
      setAccountError(apiErrorMessage(err, 'Could not save your sign-in details. Please try again.'));
    } finally {
      setAccountSaving(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 space-y-8">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 flex items-center space-x-3">
          <UserIcon className="w-7 h-7 text-indigo-600" aria-hidden="true" />
          <span>Your profile</span>
        </h1>
        <p className="text-slate-500 text-sm mt-1">
          Your details, photo and sign-in.
        </p>
      </div>

      {profileError && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm flex items-center space-x-2">
          <AlertCircle className="w-5 h-5 text-red-600 flex-shrink-0" aria-hidden="true" />
          <span>{profileError}</span>
        </div>
      )}

      {message && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center space-x-2">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0" aria-hidden="true" />
          <span>{message}</span>
        </div>
      )}

      {!profile ? (
        profileLoading || retrying ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-8 space-y-4 animate-pulse" aria-busy="true" aria-label="Loading your profile">
            <div className="h-5 w-40 rounded bg-slate-200" />
            <div className="h-11 rounded-xl bg-slate-100" />
            <div className="h-24 rounded-xl bg-slate-100" />
          </div>
        ) : (
          <div role="alert" className="bg-white rounded-2xl border border-rose-200 p-8 space-y-3">
            <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
              <AlertCircle className="w-5 h-5 text-rose-600" aria-hidden="true" />
              <span>Could not load your profile</span>
            </h2>
            <p className="text-sm text-slate-600">
              {profileLoadFailed
                ? 'Your saved details are safe. Nothing can be edited here until they load, so nothing is overwritten.'
                : 'Your details are not available right now.'}
            </p>
            <button
              type="button"
              onClick={async () => {
                setRetrying(true);
                try {
                  await refreshProfile();
                } finally {
                  setRetrying(false);
                }
              }}
              className="min-h-11 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold"
            >
              Retry
            </button>
          </div>
        )
      ) : (
      <>
      {/* Profile details */}
      <form onSubmit={handleSave} className="bg-white rounded-2xl border border-slate-200 p-8 space-y-6">
        <h2 className="text-lg font-semibold text-slate-900 border-b border-slate-100 pb-3 flex items-center space-x-2">
          <Award className="w-5 h-5 text-indigo-600" aria-hidden="true" />
          <span>Profile details</span>
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <label htmlFor="profile-credentials" className="block text-sm font-medium text-slate-700 mb-1 flex items-center space-x-2">
              <Award className="w-4 h-4 text-indigo-600" aria-hidden="true" />
              <span>Credentials</span>
            </label>
            <input
              id="profile-credentials"
              autoComplete="organization-title"
              type="text"
              required
              value={credentials}
              onChange={(e) => setCredentials(e.target.value)}
              className="w-full min-h-11 px-4 py-2.5 rounded-xl border border-slate-300 text-base focus:ring-2 focus:ring-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <ExpertisePicker
              idPrefix="profile"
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
            <label htmlFor="profile-phone" className="block text-sm font-medium text-slate-700 mb-1 flex items-center space-x-2">
              <Phone className="w-4 h-4 text-indigo-600" aria-hidden="true" />
              <span>Phone</span>
            </label>
            <input
              id="profile-phone"
              autoComplete="tel"
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full min-h-11 px-4 py-2.5 rounded-xl border border-slate-300 text-base focus:ring-2 focus:ring-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="profile-timezone" className="block text-sm font-medium text-slate-700 mb-1 flex items-center space-x-2">
              <Globe className="w-4 h-4 text-indigo-600" aria-hidden="true" />
              <span>Time zone</span>
            </label>
            <select
              id="profile-timezone"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="w-full min-h-11 px-4 py-2.5 rounded-xl border border-slate-300 text-base focus:ring-2 focus:ring-indigo-500 focus:outline-none"
            >
              {timezoneOptionsFor(timezone).map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
            <p className="text-xs text-slate-500 mt-1">All session times in this portal are shown in this zone.</p>
          </div>

          <div className="md:col-span-2 bg-slate-50 p-4 rounded-2xl border border-slate-200/80">
            <p className="block text-sm font-semibold text-slate-800 mb-2 flex items-center space-x-2">
              <Camera className="w-4 h-4 text-indigo-600" aria-hidden="true" />
              <span>Photo</span>
            </p>

            <div className="flex flex-col sm:flex-row items-center space-y-4 sm:space-y-0 sm:space-x-5">
              <div className="relative group w-20 h-20 rounded-full border-2 border-indigo-200 overflow-hidden bg-indigo-50 flex items-center justify-center shrink-0">
                {avatarUrl && !avatarLoadFailed ? (
                  <img
                    src={resolveAvatarUrl(avatarUrl)}
                    alt="Counselor Profile"
                    className="w-full h-full object-cover"
                    onError={() => setAvatarLoadFailed(true)}
                  />
                ) : (
                  <UserIcon className="w-8 h-8 text-indigo-400" aria-hidden="true" />
                )}
                {uploadingAvatar && (
                  <div className="absolute inset-0 bg-slate-900/60 flex items-center justify-center">
                    <span className="text-2xs text-white font-semibold animate-pulse">Uploading...</span>
                  </div>
                )}
              </div>

              <div className="flex-1 space-y-2 text-center sm:text-left">
                <div className="flex flex-wrap gap-2 justify-center sm:justify-start">
                  <label
                    htmlFor="counselor-avatar-upload"
                    className="cursor-pointer px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-medium text-xs rounded-xl transition-all flex items-center space-x-1.5"
                  >
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{uploadingAvatar ? 'Uploading...' : 'Upload photo'}</span>
                  </label>
                  <input
                    id="counselor-avatar-upload"
                    type="file"
                    accept={AVATAR_ACCEPT}
                    onChange={handleAvatarFileChange}
                    className="hidden"
                  />
                  {avatarUrl && (
                    <button
                      type="button"
                      onClick={() => setAvatarUrl('')}
                      className="px-3 py-2 text-slate-500 hover:text-red-600 font-medium text-xs rounded-xl border border-slate-200 hover:border-red-200 transition-all"
                    >
                      Remove
                    </button>
                  )}
                </div>
                <p className="text-2xs text-slate-500">
                  JPG, PNG, WebP or GIF, up to 15 MB (resized automatically). A clear, recent photo of your face works best.
                </p>
              </div>
            </div>
          </div>

          <div className="md:col-span-2">
            <label htmlFor="profile-bio" className="block text-sm font-medium text-slate-700 mb-1">About you</label>
            <textarea
              id="profile-bio"
              rows={4}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              className="w-full min-h-11 px-4 py-2.5 rounded-xl border border-slate-300 text-base focus:ring-2 focus:ring-indigo-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex justify-end pt-4">
          <button
            type="submit"
            disabled={saving}
            className="px-6 py-3 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm rounded-xl transition-all flex items-center space-x-2 disabled:opacity-50"
          >
            <Save className="w-4 h-4" aria-hidden="true" />
            <span>{saving ? 'Saving...' : 'Save profile'}</span>
          </button>
        </div>
      </form>

      {/* Sign-in email and password */}
      <form onSubmit={handleSaveAccount} className="bg-white rounded-2xl border border-slate-200 p-8 space-y-6">
        <h2 className="text-lg font-semibold text-slate-900 border-b border-slate-100 pb-3 flex items-center space-x-2">
          <Lock className="w-5 h-5 text-indigo-600" aria-hidden="true" />
          <span>Sign-in and password</span>
        </h2>

        {accountMessage && (
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center space-x-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0" aria-hidden="true" />
            <span>{accountMessage}</span>
          </div>
        )}

        {accountError && (
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-center space-x-2">
            <ShieldAlert className="w-5 h-5 text-rose-600 flex-shrink-0" aria-hidden="true" />
            <span>{accountError}</span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="md:col-span-2">
            <label htmlFor="profile-email" className="block text-sm font-medium text-slate-700 mb-1 flex items-center space-x-2">
              <Mail className="w-4 h-4 text-indigo-600" aria-hidden="true" />
              <span>Sign-in email</span>
            </label>
            <input
              id="profile-email"
              autoComplete="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full min-h-11 px-4 py-2.5 rounded-xl border border-slate-300 text-base focus:ring-2 focus:ring-indigo-500 focus:outline-none"
            />
            <p className="text-xs text-slate-500 mt-1">You sign in to this portal with this email.</p>
          </div>

          <div className="md:col-span-2 pt-2 border-t border-slate-100">
            <h3 className="text-sm font-semibold text-slate-800 mb-1">Change password (optional)</h3>
            <p className="text-xs text-slate-500 mb-3">Enter your current password to change your sign-in email or password.</p>
          </div>

          <div>
            <label htmlFor="profile-current-password" className="block text-sm font-medium text-slate-700 mb-1">Current password</label>
            <input
              id="profile-current-password"
              autoComplete="current-password"
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Your current password"
              className="w-full min-h-11 px-4 py-2.5 rounded-xl border border-slate-300 text-base focus:ring-2 focus:ring-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="profile-new-password" className="block text-sm font-medium text-slate-700 mb-1">New password</label>
            <input
              id="profile-new-password"
              autoComplete="new-password"
              type="password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Minimum 8 characters"
              className="w-full min-h-11 px-4 py-2.5 rounded-xl border border-slate-300 text-base focus:ring-2 focus:ring-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="profile-confirm-password" className="block text-sm font-medium text-slate-700 mb-1">Confirm new password</label>
            <input
              id="profile-confirm-password"
              autoComplete="new-password"
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter new password"
              className="w-full min-h-11 px-4 py-2.5 rounded-xl border border-slate-300 text-base focus:ring-2 focus:ring-indigo-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="flex justify-end pt-4">
          <button
            type="submit"
            disabled={accountSaving}
            className="px-6 py-3 bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm rounded-xl transition-all flex items-center space-x-2 disabled:opacity-50"
          >
            <Lock className="w-4 h-4" aria-hidden="true" />
            <span>{accountSaving ? 'Saving...' : 'Save sign-in details'}</span>
          </button>
        </div>
      </form>
      </>
      )}
    </div>
  );
};

