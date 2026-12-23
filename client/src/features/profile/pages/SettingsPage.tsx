import { zodResolver } from '@hookform/resolvers/zod';
import {
  type ConfirmationResult,
  EmailAuthProvider,
  GoogleAuthProvider,
  reauthenticateWithCredential,
  reauthenticateWithPhoneNumber,
  reauthenticateWithPopup,
  RecaptchaVerifier,
  updatePassword,
} from 'firebase/auth';
import {
  type ChangeEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import { Alert } from '../../../components/ui/Alert';
import { Avatar } from '../../../components/ui/Avatar';
import { Button } from '../../../components/ui/Button';
import { Icon } from '../../../components/ui/Icon';
import { Modal } from '../../../components/ui/Modal';
import {
  PasswordField,
  TextAreaField,
  TextField,
} from '../../../components/ui/TextField';
import { auth } from '../../../lib/firebase';
import { deleteMyAccount } from '../../auth/api';
import { useAuth } from '../../auth/hooks';
import { formatAuthError } from '../../auth/lib/firebase-auth-errors';
import { cancelPresenceOnDisconnect } from '../../realtime/presence';
import { useUpdateProfile } from '../hooks';
import { uploadUserAvatar, validateAvatarFile } from '../lib/avatar-upload';
import {
  type ChangePasswordFormValues,
  changePasswordSchema,
  type EditProfileFormValues,
  editProfileSchema,
} from '../schemas';

function Section({
  title,
  description,
  children,
  tone = 'default',
}: {
  title: string;
  description?: string;
  children: ReactNode;
  tone?: 'default' | 'danger';
}) {
  return (
    <section
      className={`surface p-5 ${tone === 'danger' ? 'border-danger/20' : ''}`}
    >
      <h2 className="text-sm font-semibold">{title}</h2>
      {description && (
        <p className="mt-0.5 text-[13px] text-text-muted">{description}</p>
      )}
      <div className="mt-4">{children}</div>
    </section>
  );
}

export function SettingsPage() {
  const { firebaseUser, profile, isPasswordProvider, signOut } = useAuth();
  const updateProfile = useUpdateProfile();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [avatarBusy, setAvatarBusy] = useState(false);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordNotice, setPasswordNotice] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deletePassword, setDeletePassword] = useState('');
  const [deletePhoneConfirmation, setDeletePhoneConfirmation] =
    useState<ConfirmationResult | null>(null);
  const [deleteOtpCode, setDeleteOtpCode] = useState('');
  const deleteRecaptchaContainerRef = useRef<HTMLDivElement | null>(null);
  const deleteRecaptchaVerifierRef = useRef<RecaptchaVerifier | null>(null);

  const isGoogleProvider = Boolean(
    firebaseUser?.providerData.some(p => p.providerId === 'google.com'),
  );
  const isPhoneProvider = Boolean(
    firebaseUser?.providerData.some(p => p.providerId === 'phone'),
  );

  const clearDeleteRecaptcha = () => {
    if (deleteRecaptchaVerifierRef.current) {
      try {
        deleteRecaptchaVerifierRef.current.clear();
      } catch {
        // Ignore cleanup errors
      }
      deleteRecaptchaVerifierRef.current = null;
    }
    if (deleteRecaptchaContainerRef.current) {
      deleteRecaptchaContainerRef.current.replaceChildren();
    }
  };

  useEffect(() => {
    if (!deleteOpen) {
      clearDeleteRecaptcha();
      setDeletePassword('');
      setDeletePhoneConfirmation(null);
      setDeleteOtpCode('');
    }
    return () => {
      clearDeleteRecaptcha();
    };
  }, [deleteOpen]);

  const profileForm = useForm<EditProfileFormValues>({
    resolver: zodResolver(editProfileSchema),
    defaultValues: { firstName: '', lastName: '', bio: '' },
  });

  const passwordForm = useForm<ChangePasswordFormValues>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: '', newPassword: '' },
  });

  const watchedBio = useWatch({ control: profileForm.control, name: 'bio' });

  useEffect(() => {
    if (profile) {
      profileForm.reset({
        firstName: profile.firstName,
        lastName: profile.lastName,
        bio: profile.bio,
      });
    }
  }, [profile, profileForm]);

  const displayName =
    profile?.displayName || firebaseUser?.displayName || 'Account';

  const handleSaveProfile = async (values: EditProfileFormValues) => {
    setProfileError(null);
    setProfileNotice(null);
    try {
      await updateProfile.mutateAsync({
        firstName: values.firstName,
        lastName: values.lastName,
        bio: values.bio,
      });
      setProfileNotice('Profile updated.');
    } catch (err) {
      setProfileError(formatAuthError(err));
    }
  };

  const changeAvatar = async (
    task: () => Promise<Parameters<typeof updateProfile.mutateAsync>[0]>,
    success: string,
  ) => {
    setAvatarBusy(true);
    setProfileError(null);
    setProfileNotice(null);
    try {
      await updateProfile.mutateAsync(await task());
      setProfileNotice(success);
    } catch (err) {
      setProfileError(formatAuthError(err));
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleAvatarSelected = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !firebaseUser) return;
    const check = validateAvatarFile(file);
    if (!check.ok) {
      setProfileError(check.error);
      return;
    }
    void changeAvatar(
      () => uploadUserAvatar(firebaseUser.uid, file),
      'Profile photo updated.',
    );
  };

  const handleChangePassword = async (values: ChangePasswordFormValues) => {
    setPasswordError(null);
    setPasswordNotice(null);
    const user = auth.currentUser;
    if (!user?.email) {
      setPasswordError('No email and password sign-in is active.');
      return;
    }
    setPasswordBusy(true);
    try {
      await reauthenticateWithCredential(
        user,
        EmailAuthProvider.credential(user.email, values.currentPassword),
      );
      await updatePassword(user, values.newPassword);
      passwordForm.reset();
      setPasswordNotice('Password updated.');
    } catch (err) {
      setPasswordError(formatAuthError(err));
    } finally {
      setPasswordBusy(false);
    }
  };

  const executeAccountDeletion = async () => {
    const user = auth.currentUser;
    if (!user) {
      setDeleteError('You are no longer signed in.');
      return;
    }
    let deleted = false;
    try {
      await cancelPresenceOnDisconnect(user.uid);
      await user.getIdToken(true);
      await deleteMyAccount();
      deleted = true;
    } catch (err) {
      setDeleteError(formatAuthError(err));
    } finally {
      if (deleted) {
        try {
          await signOut({ skipOfflineWrite: true });
        } catch {
          // Account is already deleted on the server; proceed with local cleanup.
        }
        setDeleteOpen(false);
        void navigate('/');
      }
    }
  };

  const handleSendDeletePhoneCode = async () => {
    const user = auth.currentUser;
    if (!user?.phoneNumber) {
      setDeleteError('No phone number is associated with this account.');
      return;
    }
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      clearDeleteRecaptcha();
      const host = deleteRecaptchaContainerRef.current;
      if (!host) {
        throw new Error('Verification widget container is not ready.');
      }
      const mountNode = document.createElement('div');
      host.appendChild(mountNode);
      const verifier = new RecaptchaVerifier(auth, mountNode, {
        size: 'invisible',
      });
      deleteRecaptchaVerifierRef.current = verifier;
      const confirmation = await reauthenticateWithPhoneNumber(
        user,
        user.phoneNumber,
        verifier,
      );
      setDeletePhoneConfirmation(confirmation);
    } catch (err) {
      clearDeleteRecaptcha();
      setDeleteError(formatAuthError(err));
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleDelete = async () => {
    const user = auth.currentUser;
    if (!user) {
      setDeleteError('You are no longer signed in.');
      return;
    }
    setDeleteBusy(true);
    setDeleteError(null);
    try {
      if (isPasswordProvider && user.email) {
        if (!deletePassword) {
          setDeleteError('Please enter your current password to confirm.');
          return;
        }
        await reauthenticateWithCredential(
          user,
          EmailAuthProvider.credential(user.email, deletePassword),
        );
      } else if (isGoogleProvider) {
        const provider = new GoogleAuthProvider();
        if (user.email) {
          provider.setCustomParameters({ login_hint: user.email });
        }
        await reauthenticateWithPopup(user, provider);
      } else if (isPhoneProvider) {
        if (!deletePhoneConfirmation) {
          setDeleteError('Request a verification code first.');
          return;
        }
        if (!/^\d{6}$/.test(deleteOtpCode.trim())) {
          setDeleteError('Enter the 6-digit verification code.');
          return;
        }
        await deletePhoneConfirmation.confirm(deleteOtpCode.trim());
      } else {
        setDeleteError(
          'Unable to verify your sign-in provider. Please sign out and sign in again before deleting your account.',
        );
        return;
      }
      await executeAccountDeletion();
    } catch (err) {
      setDeleteError(formatAuthError(err));
    } finally {
      setDeleteBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <h1 className="mb-1 text-lg font-semibold">Settings</h1>

      <Section
        title="Profile"
        description="How you appear to other people on Chirp."
      >
        <div className="mb-5 flex items-center gap-4">
          <Avatar
            src={profile?.photoURL ?? firebaseUser?.photoURL}
            name={displayName}
            size="lg"
          />
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              className="sr-only"
              tabIndex={-1}
              aria-label="Upload profile photo"
              onChange={handleAvatarSelected}
            />
            <div className="flex gap-2">
              <Button
                size="sm"
                loading={avatarBusy}
                icon={<Icon name="image" size={14} />}
                onClick={() => fileInputRef.current?.click()}
              >
                Upload photo
              </Button>
              {profile?.photoURL && (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={avatarBusy}
                  onClick={() =>
                    void changeAvatar(
                      () =>
                        Promise.resolve({
                          photoURL: null,
                          photoStoragePath: null,
                        }),
                      'Profile photo removed.',
                    )
                  }
                >
                  Remove
                </Button>
              )}
            </div>
            <p className="mt-1.5 text-xs text-text-muted">
              JPEG, PNG, WebP or GIF, up to 5 MB.
            </p>
          </div>
        </div>

        <form
          noValidate
          onSubmit={e => void profileForm.handleSubmit(handleSaveProfile)(e)}
          className="space-y-3.5"
        >
          {profileError && <Alert variant="error">{profileError}</Alert>}
          {profileNotice && <Alert variant="success">{profileNotice}</Alert>}
          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <TextField
              label="First name"
              maxLength={60}
              error={profileForm.formState.errors.firstName?.message}
              {...profileForm.register('firstName')}
            />
            <TextField
              label="Last name"
              maxLength={60}
              error={profileForm.formState.errors.lastName?.message}
              {...profileForm.register('lastName')}
            />
          </div>
          <TextAreaField
            label="Bio"
            rows={3}
            maxLength={280}
            hint={`${(watchedBio ?? '').length}/280`}
            error={profileForm.formState.errors.bio?.message}
            {...profileForm.register('bio')}
          />
          <div className="flex justify-end">
            <Button
              type="submit"
              variant="primary"
              loading={updateProfile.isPending}
            >
              Save changes
            </Button>
          </div>
        </form>
      </Section>

      {isPasswordProvider && (
        <Section
          title="Password"
          description="Confirm your current password to choose a new one."
        >
          <form
            noValidate
            onSubmit={e =>
              void passwordForm.handleSubmit(handleChangePassword)(e)
            }
            className="space-y-3.5"
          >
            {passwordError && <Alert variant="error">{passwordError}</Alert>}
            {passwordNotice && (
              <Alert variant="success">{passwordNotice}</Alert>
            )}
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <PasswordField
                label="Current password"
                autoComplete="current-password"
                error={passwordForm.formState.errors.currentPassword?.message}
                {...passwordForm.register('currentPassword')}
              />
              <PasswordField
                label="New password"
                autoComplete="new-password"
                error={passwordForm.formState.errors.newPassword?.message}
                {...passwordForm.register('newPassword')}
              />
            </div>
            <div className="flex justify-end">
              <Button type="submit" loading={passwordBusy}>
                Update password
              </Button>
            </div>
          </form>
        </Section>
      )}

      <Section
        title="Account"
        description="Sign out, or delete your account and everything you have posted."
        tone="danger"
      >
        <div className="flex flex-wrap gap-2">
          <Button
            icon={<Icon name="logOut" size={15} />}
            onClick={() => void signOut().then(() => navigate('/'))}
          >
            Log out
          </Button>
          <Button
            variant="danger"
            icon={<Icon name="trash" size={15} />}
            onClick={() => {
              setDeleteError(null);
              setDeleteOpen(true);
            }}
          >
            Delete account
          </Button>
        </div>
      </Section>

      <Modal
        open={deleteOpen}
        onClose={deleteBusy ? undefined : () => setDeleteOpen(false)}
        titleId="delete-account-title"
      >
        <h2 id="delete-account-title" className="text-[17px] font-semibold">
          Delete your account?
        </h2>
        <p className="mt-2 text-[13px] leading-relaxed text-text-secondary">
          This is permanent. Your profile, posts, comments, reactions and
          uploaded photos will be deleted and cannot be recovered.
        </p>

        {isPasswordProvider && (
          <div className="mt-4">
            <PasswordField
              label="Confirm your password"
              autoComplete="current-password"
              value={deletePassword}
              onChange={e => setDeletePassword(e.target.value)}
            />
          </div>
        )}

        {!isPasswordProvider && isGoogleProvider && (
          <p className="mt-3 text-xs text-text-muted">
            You will be asked to confirm with your Google account before
            deletion.
          </p>
        )}

        {!isPasswordProvider && !isGoogleProvider && isPhoneProvider && (
          <div className="mt-4 space-y-3">
            {!deletePhoneConfirmation ? (
              <p className="text-xs text-text-muted">
                For your security, we will send a 6-digit SMS code to{' '}
                <span className="font-medium text-text-primary">
                  {firebaseUser?.phoneNumber}
                </span>{' '}
                before deleting your account.
              </p>
            ) : (
              <TextField
                label="6-digit SMS verification code"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={deleteOtpCode}
                onChange={e => setDeleteOtpCode(e.target.value)}
              />
            )}
            <div ref={deleteRecaptchaContainerRef} />
          </div>
        )}

        {deleteError && (
          <Alert variant="error" className="mt-4">
            {deleteError}
          </Alert>
        )}
        <div className="mt-6 flex justify-end gap-2">
          <Button disabled={deleteBusy} onClick={() => setDeleteOpen(false)}>
            Cancel
          </Button>
          {!isPasswordProvider &&
          !isGoogleProvider &&
          isPhoneProvider &&
          !deletePhoneConfirmation ? (
            <Button
              variant="danger-solid"
              loading={deleteBusy}
              onClick={() => void handleSendDeletePhoneCode()}
            >
              Send SMS code
            </Button>
          ) : (
            <Button
              variant="danger-solid"
              loading={deleteBusy}
              onClick={() => void handleDelete()}
            >
              {!isPasswordProvider && isGoogleProvider
                ? 'Confirm with Google & delete'
                : 'Delete permanently'}
            </Button>
          )}
        </div>
      </Modal>
    </div>
  );
}
