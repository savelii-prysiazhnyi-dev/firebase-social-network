import { zodResolver } from '@hookform/resolvers/zod';
import { updatePassword } from 'firebase/auth';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Alert } from '../../../components/ui/Alert';
import { Button } from '../../../components/ui/Button';
import { PasswordField } from '../../../components/ui/TextField';
import { auth } from '../../../lib/firebase';
import { useAuth } from '../../auth/hooks';
import { formatAuthError } from '../../auth/lib/firebase-auth-errors';
import { reauthenticateWithPassword } from '../lib/reauthenticate';
import {
  type ChangePasswordFormValues,
  changePasswordSchema,
} from '../schemas';
import { SettingsSection } from './SettingsSection';

export function PasswordSection() {
  const { isPasswordProvider } = useAuth();
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordNotice, setPasswordNotice] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  const passwordForm = useForm<ChangePasswordFormValues>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: '', newPassword: '' },
  });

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
      await reauthenticateWithPassword(
        user,
        user.email,
        values.currentPassword,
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

  if (!isPasswordProvider) return null;

  return (
    <SettingsSection
      title="Password"
      description="Confirm your current password to choose a new one."
    >
      <form
        noValidate
        onSubmit={e => void passwordForm.handleSubmit(handleChangePassword)(e)}
        className="space-y-3.5"
      >
        {passwordError && <Alert variant="error">{passwordError}</Alert>}
        {passwordNotice && <Alert variant="success">{passwordNotice}</Alert>}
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
    </SettingsSection>
  );
}
