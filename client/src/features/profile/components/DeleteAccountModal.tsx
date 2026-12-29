import {
  type ConfirmationResult,
  reauthenticateWithPhoneNumber,
} from 'firebase/auth';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert } from '../../../components/ui/Alert';
import { Button } from '../../../components/ui/Button';
import { Modal } from '../../../components/ui/Modal';
import { PasswordField, TextField } from '../../../components/ui/TextField';
import { auth } from '../../../lib/firebase';
import { deleteMyAccount } from '../../auth/api';
import { useAuth } from '../../auth/hooks';
import { useRecaptcha } from '../../auth/hooks/useRecaptcha';
import { formatAuthError } from '../../auth/lib/firebase-auth-errors';
import { ApiError } from '../../../lib/api';
import { reauthenticateForDeletion } from '../lib/reauthenticate';

export function DeleteAccountModal({ onClose }: { onClose: () => void }) {
  const { firebaseUser, isPasswordProvider, signOut } = useAuth();
  const navigate = useNavigate();
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deletePassword, setDeletePassword] = useState('');
  const [deletePhoneConfirmation, setDeletePhoneConfirmation] =
    useState<ConfirmationResult | null>(null);
  const [deleteOtpCode, setDeleteOtpCode] = useState('');
  const { recaptchaContainerRef, createRecaptchaVerifier, clearRecaptcha } =
    useRecaptcha();

  const isGoogleProvider = Boolean(
    firebaseUser?.providerData.some(p => p.providerId === 'google.com'),
  );
  const isPhoneProvider = Boolean(
    firebaseUser?.providerData.some(p => p.providerId === 'phone'),
  );

  const executeAccountDeletion = async () => {
    const user = auth.currentUser;
    if (!user) {
      setDeleteError('You are no longer signed in.');
      return;
    }
    await user.getIdToken(true);
    try {
      await deleteMyAccount();
    } catch (err) {
      setDeleteError(
        err instanceof ApiError &&
          (err.statusCode === 0 || err.statusCode >= 500)
          ? 'We couldn’t confirm your request. Deletion may already be in progress. If you’re still signed in, you can safely retry.'
          : formatAuthError(err),
      );
      return;
    }
    let signOutFailed = false;
    try {
      await signOut({ skipOfflineWrite: true });
    } catch {
      signOutFailed = true;
    }
    onClose();
    void navigate('/', {
      replace: true,
      state: { deletionRequested: true, signOutFailed },
    });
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
      const verifier = createRecaptchaVerifier();
      const confirmation = await reauthenticateWithPhoneNumber(
        user,
        user.phoneNumber,
        verifier,
      );
      setDeletePhoneConfirmation(confirmation);
    } catch (err) {
      clearRecaptcha();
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
      const error = await reauthenticateForDeletion(
        user,
        {
          password: isPasswordProvider,
          google: isGoogleProvider,
          phone: isPhoneProvider,
        },
        {
          password: deletePassword,
          confirmation: deletePhoneConfirmation,
          otpCode: deleteOtpCode,
        },
      );
      if (error) {
        setDeleteError(error);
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
    <Modal
      open
      onClose={deleteBusy ? undefined : onClose}
      titleId="delete-account-title"
    >
      <h2 id="delete-account-title" className="text-[17px] font-semibold">
        Delete your account?
      </h2>
      <p className="mt-2 text-[13px] leading-relaxed text-text-secondary">
        You’ll be signed out when your request is accepted. Your profile, posts,
        comments, reactions and photos will be removed in the background. This
        cannot be undone.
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
          You will be asked to confirm with your Google account before deletion.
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
          <div ref={recaptchaContainerRef} />
        </div>
      )}

      {deleteError && (
        <Alert variant="error" className="mt-4">
          {deleteError}
        </Alert>
      )}
      <div className="mt-6 flex justify-end gap-2">
        <Button disabled={deleteBusy} onClick={onClose}>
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
  );
}
