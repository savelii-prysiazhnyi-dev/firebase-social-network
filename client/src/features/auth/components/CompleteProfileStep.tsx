import { viewerAvatar } from '../viewer-avatar';
import { type ChangeEvent, useRef } from 'react';
import { type UseFormReturn, useWatch } from 'react-hook-form';
import { Avatar } from '../../../components/ui/Avatar';
import { Button } from '../../../components/ui/Button';
import { Icon } from '../../../components/ui/Icon';
import { TextAreaField, TextField } from '../../../components/ui/TextField';
import { updateMyProfile } from '../../profile/api';
import {
  uploadUserAvatar,
  validateAvatarFile,
} from '../../profile/lib/avatar-upload';
import { useAuth } from '../hooks';
import { formatAuthError } from '../lib/firebase-auth-errors';
import type { CompleteProfileFormValues } from '../schemas';
import type { AuthStepActions } from './auth-step-actions';
import { SkipLink } from './AuthStepLinks';

export function CompleteProfileStep({
  completeProfileForm,
  actions,
  avatarBusy,
  setAvatarBusy,
}: {
  completeProfileForm: UseFormReturn<CompleteProfileFormValues>;
  actions: AuthStepActions;
  avatarBusy: boolean;
  setAvatarBusy: (busy: boolean) => void;
}) {
  const { busy, run, setError } = actions;
  const {
    firebaseUser,
    profile,
    refreshProfile,
    closeAuthModal,
    skipAuthModal,
  } = useAuth();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const watchedFirstName = useWatch({
    control: completeProfileForm.control,
    name: 'firstName',
  });
  const watchedLastName = useWatch({
    control: completeProfileForm.control,
    name: 'lastName',
  });

  const profileName =
    [watchedFirstName, watchedLastName].filter(Boolean).join(' ') ||
    profile?.displayName ||
    'You';

  const handleAvatar = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !firebaseUser) return;
    const check = validateAvatarFile(file);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    setAvatarBusy(true);
    setError(null);
    try {
      const uploaded = await uploadUserAvatar(firebaseUser.uid, file);
      await updateMyProfile(uploaded);
      await refreshProfile();
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleCompleteProfile = (values: CompleteProfileFormValues) =>
    run(async () => {
      await updateMyProfile({
        firstName: values.firstName,
        lastName: values.lastName,
        bio: values.bio,
      });
      await refreshProfile();
      closeAuthModal();
    });

  return (
    <form
      noValidate
      onSubmit={e =>
        void completeProfileForm.handleSubmit(handleCompleteProfile)(e)
      }
      className="space-y-4"
    >
      <div className="flex items-center gap-4">
        <Avatar
          src={viewerAvatar(profile, firebaseUser)}
          name={profileName}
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
            onChange={e => void handleAvatar(e)}
          />
          <Button
            size="sm"
            loading={avatarBusy}
            icon={<Icon name="image" size={14} />}
            onClick={() => fileInputRef.current?.click()}
          >
            Add photo
          </Button>
          <p className="mt-1.5 text-xs text-text-muted">
            JPEG, PNG, WebP or GIF, up to 5 MB.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <TextField
          label="First name"
          maxLength={60}
          autoComplete="given-name"
          error={completeProfileForm.formState.errors.firstName?.message}
          {...completeProfileForm.register('firstName')}
        />
        <TextField
          label="Last name"
          maxLength={60}
          autoComplete="family-name"
          error={completeProfileForm.formState.errors.lastName?.message}
          {...completeProfileForm.register('lastName')}
        />
      </div>
      <TextAreaField
        label="Bio"
        rows={3}
        maxLength={280}
        placeholder="A line or two about you"
        error={completeProfileForm.formState.errors.bio?.message}
        {...completeProfileForm.register('bio')}
      />
      <Button type="submit" variant="primary" fullWidth loading={busy}>
        Save and continue
      </Button>
      <SkipLink onClick={skipAuthModal} />
    </form>
  );
}
