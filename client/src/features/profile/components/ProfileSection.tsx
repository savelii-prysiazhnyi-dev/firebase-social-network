import { viewerAvatar } from '../../auth/viewer-avatar';
import { zodResolver } from '@hookform/resolvers/zod';
import { type ChangeEvent, useEffect, useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Alert } from '../../../components/ui/Alert';
import { Avatar } from '../../../components/ui/Avatar';
import { Button } from '../../../components/ui/Button';
import { Icon } from '../../../components/ui/Icon';
import { TextAreaField, TextField } from '../../../components/ui/TextField';
import { useAuth } from '../../auth/hooks';
import { formatAuthError } from '../../auth/lib/firebase-auth-errors';
import { useUpdateProfile } from '../hooks';
import { uploadUserAvatar, validateAvatarFile } from '../lib/avatar-upload';
import { type EditProfileFormValues, editProfileSchema } from '../schemas';
import { SettingsSection } from './SettingsSection';

export function ProfileSection() {
  const { firebaseUser, profile } = useAuth();
  const updateProfile = useUpdateProfile();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [avatarBusy, setAvatarBusy] = useState(false);
  const [profileNotice, setProfileNotice] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  const profileForm = useForm<EditProfileFormValues>({
    resolver: zodResolver(editProfileSchema),
    defaultValues: { firstName: '', lastName: '', bio: '' },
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

  return (
    <SettingsSection
      title="Profile"
      description="How you appear to other people on Chirp."
    >
      <div className="mb-5 flex items-center gap-4">
        <Avatar
          src={viewerAvatar(profile, firebaseUser)}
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
    </SettingsSection>
  );
}
