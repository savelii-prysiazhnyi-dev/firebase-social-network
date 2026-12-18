import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  updatePassword,
} from 'firebase/auth';
import {
  type ChangeEvent,
  type FormEvent,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert } from '../../../components/ui/Alert';
import { Avatar } from '../../../components/ui/Avatar';
import { Modal } from '../../../components/ui/Modal';
import { Spinner } from '../../../components/ui/Spinner';
import { auth } from '../../../lib/firebase';
import { deleteMyAccount } from '../../auth/api';
import { useAuth } from '../../auth/hooks';
import { formatAuthError } from '../../auth/lib/firebase-auth-errors';
import { useUpdateProfile } from '../hooks';
import { uploadUserAvatar, validateAvatarFile } from '../lib/avatar-upload';

const inputClasses =
  'w-full rounded-xl border border-border-subtle bg-bg-elevated px-3.5 py-2.5 text-sm text-text-primary placeholder:text-text-muted transition focus:border-border-strong focus:ring-2 focus:ring-accent-primary/40 focus:outline-none';

const labelClasses = 'mb-1.5 block text-xs font-medium text-text-secondary';

export function SettingsPage() {
  const { firebaseUser, profile, isPasswordProvider, signOut } = useAuth();
  const updateProfileMutation = useUpdateProfile();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Profile form state
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [bio, setBio] = useState('');
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  // Accent preset preview toggle (semantic vs monochrome)
  const [accentPreset, setAccentPreset] = useState<'semantic' | 'monochrome'>(
    () =>
      document.documentElement.getAttribute('data-accent-preset') ===
      'monochrome'
        ? 'monochrome'
        : 'semantic',
  );

  // Change password state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordNotice, setPasswordNotice] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  // Delete account modal state
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    if (profile) {
      setFirstName(profile.firstName);
      setLastName(profile.lastName);
      setBio(profile.bio);
    }
  }, [profile]);

  const handlePresetChange = (preset: 'semantic' | 'monochrome') => {
    setAccentPreset(preset);
    document.documentElement.setAttribute('data-accent-preset', preset);
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    setProfileNotice(null);
    try {
      await updateProfileMutation.mutateAsync({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        bio: bio.trim(),
      });
      setProfileNotice('Profile updated.');
    } catch (err) {
      setProfileError(formatAuthError(err));
    }
  };

  const handleAvatarSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !firebaseUser) return;

    const validation = validateAvatarFile(file);
    if (!validation.ok) {
      setProfileError(validation.error);
      return;
    }

    setAvatarBusy(true);
    setProfileError(null);
    setProfileNotice(null);
    try {
      const uploaded = await uploadUserAvatar(firebaseUser.uid, file);
      await updateProfileMutation.mutateAsync({
        photoURL: uploaded.photoURL,
        photoStoragePath: uploaded.photoStoragePath,
      });
      setProfileNotice('Profile photo updated.');
    } catch (err) {
      setProfileError(formatAuthError(err));
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setAvatarBusy(true);
    setProfileError(null);
    setProfileNotice(null);
    try {
      await updateProfileMutation.mutateAsync({
        photoURL: null,
        photoStoragePath: null,
      });
      setProfileNotice('Profile photo removed.');
    } catch (err) {
      setProfileError(formatAuthError(err));
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleChangePassword = async (e: FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    setPasswordNotice(null);

    if (newPassword !== confirmNewPassword) {
      setPasswordError('New passwords do not match.');
      return;
    }
    if (!auth.currentUser || !auth.currentUser.email) {
      setPasswordError('No email/password account is active.');
      return;
    }

    setPasswordBusy(true);
    try {
      const credential = EmailAuthProvider.credential(
        auth.currentUser.email,
        currentPassword,
      );
      await reauthenticateWithCredential(auth.currentUser, credential);
      await updatePassword(auth.currentUser, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setPasswordNotice('Password updated successfully.');
    } catch (err) {
      setPasswordError(formatAuthError(err));
    } finally {
      setPasswordBusy(false);
    }
  };

  const handleDeleteAccount = async () => {
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      await deleteMyAccount();
      await signOut();
      setDeleteModalOpen(false);
      void navigate('/');
    } catch (err) {
      setDeleteError(formatAuthError(err));
    } finally {
      setDeleteBusy(false);
    }
  };

  const displayName =
    profile?.displayName || firebaseUser?.displayName || 'Account';

  return (
    <div className="space-y-6">
      <div>
        <p className="text-[11px] font-medium tracking-wider text-text-muted uppercase">
          Account
        </p>
        <h1 className="text-2xl font-semibold tracking-tight text-text-primary">
          Settings
        </h1>
      </div>

      {/* Profile & Avatar Card */}
      <section className="rounded-2xl border border-border-subtle bg-bg-surface p-6">
        <h2 className="text-base font-semibold text-text-primary">Profile</h2>
        <p className="mt-1 text-xs text-text-secondary">
          Manage your public display details and profile photo.
        </p>

        {profileError && (
          <Alert variant="error" className="mt-4">
            {profileError}
          </Alert>
        )}
        {profileNotice && (
          <Alert variant="success" className="mt-4">
            {profileNotice}
          </Alert>
        )}

        {/* Avatar uploader */}
        <div className="mt-5 flex flex-wrap items-center gap-4 border-b border-border-subtle pb-5">
          <Avatar
            src={profile?.photoURL ?? firebaseUser?.photoURL}
            name={displayName}
            size="lg"
          />
          <div className="space-y-2">
            <div className="flex flex-wrap gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                className="sr-only"
                aria-label="Upload profile photo"
                onChange={e => void handleAvatarSelected(e)}
              />
              <button
                type="button"
                disabled={avatarBusy}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-border-strong bg-bg-elevated px-3.5 text-xs font-medium text-text-primary transition hover:bg-bg-hover disabled:opacity-60"
              >
                {avatarBusy ? (
                  <Spinner size="sm" label="Uploading photo" />
                ) : (
                  'Upload photo'
                )}
              </button>
              {profile?.photoURL && (
                <button
                  type="button"
                  disabled={avatarBusy}
                  onClick={() => void handleRemoveAvatar()}
                  className="inline-flex min-h-10 items-center rounded-xl border border-border-subtle px-3.5 text-xs font-medium text-text-secondary transition hover:border-danger/40 hover:text-danger disabled:opacity-60"
                >
                  Remove
                </button>
              )}
            </div>
            <p className="text-xs text-text-muted">
              JPEG, PNG, WebP, or GIF up to 5 MB.
            </p>
          </div>
        </div>

        <form
          onSubmit={e => void handleSaveProfile(e)}
          className="mt-5 space-y-4"
        >
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="settings-first" className={labelClasses}>
                First name
              </label>
              <input
                id="settings-first"
                type="text"
                required
                maxLength={60}
                value={firstName}
                onChange={e => setFirstName(e.target.value)}
                className={inputClasses}
              />
            </div>
            <div>
              <label htmlFor="settings-last" className={labelClasses}>
                Last name
              </label>
              <input
                id="settings-last"
                type="text"
                maxLength={60}
                value={lastName}
                onChange={e => setLastName(e.target.value)}
                className={inputClasses}
              />
            </div>
          </div>

          <div>
            <label htmlFor="settings-bio" className={labelClasses}>
              Bio
            </label>
            <textarea
              id="settings-bio"
              rows={3}
              maxLength={280}
              value={bio}
              onChange={e => setBio(e.target.value)}
              placeholder="Write a short bio..."
              className={inputClasses}
            />
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={updateProfileMutation.isPending}
              className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-accent-primary px-5 py-2.5 text-sm font-medium text-white transition hover:bg-accent-primary-hover disabled:opacity-60"
            >
              {updateProfileMutation.isPending ? (
                <Spinner size="sm" label="Saving" />
              ) : (
                'Save changes'
              )}
            </button>
          </div>
        </form>
      </section>

      {/* Appearance Accent Preset Card */}
      <section className="rounded-2xl border border-border-subtle bg-bg-surface p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-text-primary">
              Reaction Accent Style
            </h2>
            <p className="mt-1 text-xs text-text-secondary">
              Compare semantic red dislikes vs. monochrome neutral dislikes.
            </p>
          </div>
          <div className="inline-flex rounded-xl border border-border-subtle bg-bg-elevated p-1">
            <button
              type="button"
              onClick={() => handlePresetChange('semantic')}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                accentPreset === 'semantic'
                  ? 'bg-bg-hover text-text-primary'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              Semantic
            </button>
            <button
              type="button"
              onClick={() => handlePresetChange('monochrome')}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                accentPreset === 'monochrome'
                  ? 'bg-bg-hover text-text-primary'
                  : 'text-text-secondary hover:text-text-primary'
              }`}
            >
              Monochrome
            </button>
          </div>
        </div>
      </section>

      {/* Change Password Card (email/password users only) */}
      {isPasswordProvider && (
        <section className="rounded-2xl border border-border-subtle bg-bg-surface p-6">
          <h2 className="text-base font-semibold text-text-primary">
            Change password
          </h2>
          <p className="mt-1 text-xs text-text-secondary">
            Re-enter your current password to set a new one.
          </p>

          {passwordError && (
            <Alert variant="error" className="mt-4">
              {passwordError}
            </Alert>
          )}
          {passwordNotice && (
            <Alert variant="success" className="mt-4">
              {passwordNotice}
            </Alert>
          )}

          <form
            onSubmit={e => void handleChangePassword(e)}
            className="mt-4 space-y-3.5"
          >
            <div>
              <label htmlFor="current-password" className={labelClasses}>
                Current password
              </label>
              <input
                id="current-password"
                type="password"
                required
                autoComplete="current-password"
                value={currentPassword}
                onChange={e => setCurrentPassword(e.target.value)}
                className={inputClasses}
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="new-password" className={labelClasses}>
                  New password
                </label>
                <input
                  id="new-password"
                  type="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={e => setNewPassword(e.target.value)}
                  className={inputClasses}
                />
              </div>
              <div>
                <label htmlFor="confirm-new-password" className={labelClasses}>
                  Confirm new password
                </label>
                <input
                  id="confirm-new-password"
                  type="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={confirmNewPassword}
                  onChange={e => setConfirmNewPassword(e.target.value)}
                  className={inputClasses}
                />
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={passwordBusy}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-border-strong bg-bg-elevated px-4 py-2 text-sm font-medium text-text-primary transition hover:bg-bg-hover disabled:opacity-60"
              >
                {passwordBusy ? (
                  <Spinner size="sm" label="Updating password" />
                ) : (
                  'Update password'
                )}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Session & Danger Zone */}
      <section className="rounded-2xl border border-danger/25 bg-bg-surface p-6">
        <h2 className="text-base font-semibold text-text-primary">
          Session &amp; Danger Zone
        </h2>
        <p className="mt-1 text-xs text-text-secondary">
          Sign out of this device or permanently delete your account, posts,
          comments, reactions, and uploaded media.
        </p>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => void signOut().then(() => navigate('/'))}
            className="min-h-11 rounded-xl border border-border-strong bg-bg-elevated px-4 py-2 text-sm font-medium text-text-primary transition hover:bg-bg-hover"
          >
            Log out
          </button>

          <button
            type="button"
            onClick={() => {
              setDeleteError(null);
              setDeleteModalOpen(true);
            }}
            className="min-h-11 rounded-xl border border-danger/40 bg-danger-soft px-4 py-2 text-sm font-medium text-red-200 transition hover:bg-danger/25"
          >
            Delete account
          </button>
        </div>
      </section>

      {/* Delete Account Confirmation Modal */}
      <Modal
        open={deleteModalOpen}
        onClose={deleteBusy ? undefined : () => setDeleteModalOpen(false)}
        titleId="delete-account-title"
      >
        <h2
          id="delete-account-title"
          className="text-lg font-semibold text-text-primary"
        >
          Delete your account?
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-text-secondary">
          This action is permanent. Your profile, posts, comments, reactions,
          and uploaded photos will be permanently deleted.
        </p>

        {deleteError && (
          <Alert variant="error" className="mt-4">
            {deleteError}
          </Alert>
        )}

        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <button
            type="button"
            disabled={deleteBusy}
            onClick={() => setDeleteModalOpen(false)}
            className="min-h-10 rounded-xl border border-border-strong bg-bg-elevated px-4 text-sm font-medium text-text-primary transition hover:bg-bg-hover"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={deleteBusy}
            onClick={() => void handleDeleteAccount()}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-danger px-4 text-sm font-medium text-white transition hover:bg-red-600 disabled:opacity-60"
          >
            {deleteBusy ? (
              <Spinner size="sm" label="Deleting account" />
            ) : (
              'Permanently delete'
            )}
          </button>
        </div>
      </Modal>
    </div>
  );
}
