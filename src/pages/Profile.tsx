import React, { useState, useEffect } from 'react';
import { isAxiosError } from 'axios';
import { useAuth } from '../context/AuthContext';
import { api, apiErrorMessage, resolveAvatarUrl } from '../api';
import {
  AVATAR_ACCEPT,
  AVATAR_MAX_UPLOAD_BYTES,
  avatarFileError,
  base64ByteLength,
  compressImageForUpload,
} from '../utils/imageCompressor';
import { canonicalTimeZone, timezoneOptionsFor } from '../utils/time';
import { User as UserIcon, Save, CheckCircle2, AlertCircle, Globe, Phone, Award, Tag, Lock, Mail, ShieldAlert, Upload, Camera } from 'lucide-react';
import { usePageTitle } from '../lib/usePageTitle';

export const Profile: React.FC = () => {
  usePageTitle('Profile');
  const { user, profile, refreshProfile } = useAuth();

  const [credentials, setCredentials] = useState('');
  const [specializations, setSpecializations] = useState('');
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
      setCredentials(profile.credentials || '');
      setSpecializations(Array.isArray(profile.specializations) ? profile.specializations.join(', ') : '');
      setBio(profile.bio || '');
      setPhone(profile.phone || '');
      setAvatarUrl(profile.avatarUrl || '');
      setTimezone(canonicalTimeZone(profile.user?.timezone));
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
        setMessage('Profile image updated successfully!');
        setProfileError(null);
        await refreshProfile();
      }
    } catch (err: any) {
      console.error('Avatar upload error:', err);
      // Server message first ("Only PNG, JPEG, WebP or GIF images can be uploaded",
      // "Image is too large (maximum 5 MB)"), then our own pre-upload checks.
      setProfileError(
        isAxiosError(err)
          ? apiErrorMessage(err, 'Failed to upload image. Please try another photo.')
          : (err instanceof Error && err.message) || 'Failed to upload image. Please try another photo.'
      );
      setMessage(null);
    } finally {
      setUploadingAvatar(false);
      e.target.value = '';
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    setProfileError(null);

    try {
      const res = await api.put('/counselors/me/profile', {
        credentials,
        // Drop blanks: an emptied field used to save [""] and show an empty tag to students.
        specializations: specializations.split(',').map((s) => s.trim()).filter(Boolean),
        bio,
        phone,
        avatarUrl,
        timezone,
      });

      if (res.data.success) {
        setMessage('Profile updated successfully!');
        setProfileError(null);
        refreshProfile();
      }
    } catch (err: any) {
      setProfileError(apiErrorMessage(err, 'Failed to update profile.'));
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
        setAccountError('No changes detected in email or password.');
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
        setAccountMessage('Account security details updated successfully!');
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
        refreshProfile();
      }
    } catch (err: any) {
      setAccountError(apiErrorMessage(err, 'Failed to update account details.'));
    } finally {
      setAccountSaving(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 space-y-8">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900 flex items-center space-x-3">
          <UserIcon className="w-7 h-7 text-indigo-600" />
          <span>Counselor Profile & Account Settings</span>
        </h1>
        <p className="text-slate-500 text-sm mt-1">
          Manage your public bio, credentials, specializations, login email, and password preferences.
        </p>
      </div>

      {profileError && (
        <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm flex items-center space-x-2">
          <AlertCircle className="w-5 h-5 text-red-600 flex-shrink-0" />
          <span>{profileError}</span>
        </div>
      )}

      {message && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center space-x-2">
          <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0" />
          <span>{message}</span>
        </div>
      )}

      {/* Clinical Profile Settings */}
      <form onSubmit={handleSave} className="bg-white rounded-2xl border border-slate-200 p-8 space-y-6">
        <h2 className="text-lg font-semibold text-slate-900 border-b border-slate-100 pb-3 flex items-center space-x-2">
          <Award className="w-5 h-5 text-indigo-600" />
          <span>Clinical & Professional Details</span>
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div>
            <label htmlFor="profile-credentials" className="block text-sm font-medium text-slate-700 mb-1 flex items-center space-x-2">
              <Award className="w-4 h-4 text-indigo-600" />
              <span>Professional Credentials</span>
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
            <label htmlFor="profile-specializations" className="block text-sm font-medium text-slate-700 mb-1 flex items-center space-x-2">
              <Tag className="w-4 h-4 text-indigo-600" />
              <span>Specializations (comma separated)</span>
            </label>
            <input
              id="profile-specializations"
              type="text"
              value={specializations}
              onChange={(e) => setSpecializations(e.target.value)}
              className="w-full min-h-11 px-4 py-2.5 rounded-xl border border-slate-300 text-base focus:ring-2 focus:ring-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="profile-phone" className="block text-sm font-medium text-slate-700 mb-1 flex items-center space-x-2">
              <Phone className="w-4 h-4 text-indigo-600" />
              <span>Contact Phone</span>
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
              <Globe className="w-4 h-4 text-indigo-600" />
              <span>Primary Time Zone</span>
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
              <Camera className="w-4 h-4 text-indigo-600" />
              <span>Profile Picture & Avatar</span>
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
                  <UserIcon className="w-8 h-8 text-indigo-400" />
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
                    <Upload className="w-3.5 h-3.5" />
                    <span>{uploadingAvatar ? 'Uploading Image...' : 'Upload Photo'}</span>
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
                  JPG, PNG, WebP or GIF, up to 15 MB (resized automatically). Professional high-resolution portrait recommended.
                </p>
              </div>
            </div>
          </div>

          <div className="md:col-span-2">
            <label htmlFor="profile-bio" className="block text-sm font-medium text-slate-700 mb-1">Biography & Clinical Focus</label>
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
            <Save className="w-4 h-4" />
            <span>{saving ? 'Updating...' : 'Save Profile Details'}</span>
          </button>
        </div>
      </form>

      {/* Account Credentials & Security Settings */}
      <form onSubmit={handleSaveAccount} className="bg-white rounded-2xl border border-slate-200 p-8 space-y-6">
        <h2 className="text-lg font-semibold text-slate-900 border-b border-slate-100 pb-3 flex items-center space-x-2">
          <Lock className="w-5 h-5 text-indigo-600" />
          <span>Account & Security Settings</span>
        </h2>

        {accountMessage && (
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center space-x-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 flex-shrink-0" />
            <span>{accountMessage}</span>
          </div>
        )}

        {accountError && (
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm flex items-center space-x-2">
            <ShieldAlert className="w-5 h-5 text-rose-600 flex-shrink-0" />
            <span>{accountError}</span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="md:col-span-2">
            <label htmlFor="profile-email" className="block text-sm font-medium text-slate-700 mb-1 flex items-center space-x-2">
              <Mail className="w-4 h-4 text-indigo-600" />
              <span>Login Email Address</span>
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
            <p className="text-xs text-slate-500 mt-1">This email is used to log in to the counselor portal.</p>
          </div>

          <div className="md:col-span-2 pt-2 border-t border-slate-100">
            <h3 className="text-sm font-semibold text-slate-800 mb-1">Change Password (Optional)</h3>
            <p className="text-xs text-slate-500 mb-3">Your current password is needed to change your login email or password.</p>
          </div>

          <div>
            <label htmlFor="profile-current-password" className="block text-sm font-medium text-slate-700 mb-1">Current Password</label>
            <input
              id="profile-current-password"
              autoComplete="current-password"
              type="password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Required to change email or password"
              className="w-full min-h-11 px-4 py-2.5 rounded-xl border border-slate-300 text-base focus:ring-2 focus:ring-indigo-500 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="profile-new-password" className="block text-sm font-medium text-slate-700 mb-1">New Password</label>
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
            <label htmlFor="profile-confirm-password" className="block text-sm font-medium text-slate-700 mb-1">Confirm New Password</label>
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
            <Lock className="w-4 h-4" />
            <span>{accountSaving ? 'Updating...' : 'Update Account & Security'}</span>
          </button>
        </div>
      </form>
    </div>
  );
};

