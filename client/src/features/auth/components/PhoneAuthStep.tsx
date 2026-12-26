import { zodResolver } from '@hookform/resolvers/zod';
import {
  type ConfirmationResult,
  getAdditionalUserInfo,
  signInWithPhoneNumber,
} from 'firebase/auth';
import { useState } from 'react';
import { type UseFormReturn, useForm } from 'react-hook-form';
import { Button } from '../../../components/ui/Button';
import { Icon } from '../../../components/ui/Icon';
import { TextField } from '../../../components/ui/TextField';
import { auth } from '../../../lib/firebase';
import { syncUserProfile } from '../api';
import { useAuth } from '../hooks';
import { useRecaptcha } from '../hooks/useRecaptcha';
import {
  type PhoneNumberFormValues,
  type PhoneOtpFormValues,
  phoneOtpSchema,
} from '../schemas';
import type { UserProfile } from '../types';
import type { AuthStepActions } from './auth-step-actions';
import { SkipLink, TextLink } from './AuthStepLinks';

export function PhoneAuthStep({
  phoneForm,
  actions,
  onSignedIn,
}: {
  phoneForm: UseFormReturn<PhoneNumberFormValues>;
  actions: AuthStepActions;
  onSignedIn: (isNewUser: boolean, profile: UserProfile) => void;
}) {
  const { busy, run, switchStep, setError, setNotice } = actions;
  const { refreshProfile, skipAuthModal } = useAuth();
  const [pendingPhone, setPendingPhone] = useState('');
  const [confirmationResult, setConfirmationResult] =
    useState<ConfirmationResult | null>(null);
  const { recaptchaContainerRef, clearRecaptcha, createRecaptchaVerifier } =
    useRecaptcha();
  const otpForm = useForm<PhoneOtpFormValues>({
    resolver: zodResolver(phoneOtpSchema),
    defaultValues: { code: '' },
  });

  const handleSendPhoneCode = (values: PhoneNumberFormValues) =>
    run(async () => {
      try {
        const verifier = createRecaptchaVerifier();
        const result = await signInWithPhoneNumber(
          auth,
          values.phoneNumber,
          verifier,
        );
        setPendingPhone(values.phoneNumber);
        setConfirmationResult(result);
        otpForm.reset({ code: '' });
        setNotice('Verification code sent.');
      } catch (err) {
        clearRecaptcha();
        throw err;
      }
    });

  const handleResendPhoneCode = () =>
    run(async () => {
      if (!pendingPhone) return;
      try {
        const verifier = createRecaptchaVerifier();
        const result = await signInWithPhoneNumber(
          auth,
          pendingPhone,
          verifier,
        );
        setConfirmationResult(result);
        otpForm.reset({ code: '' });
        setNotice('A new verification code has been sent.');
      } catch (err) {
        clearRecaptcha();
        throw err;
      }
    });

  const handleVerifyPhoneOtp = (values: PhoneOtpFormValues) =>
    run(async () => {
      if (!confirmationResult) {
        setError('Please request a verification code first.');
        return;
      }
      const cred = await confirmationResult.confirm(values.code);
      const isNewUser = getAdditionalUserInfo(cred)?.isNewUser === true;
      const synced = await syncUserProfile({});
      await refreshProfile();
      setConfirmationResult(null);
      clearRecaptcha();
      otpForm.reset({ code: '' });
      onSignedIn(isNewUser, synced);
    });

  return (
    <div>
      <div ref={recaptchaContainerRef} />
      {!confirmationResult ? (
        <form
          noValidate
          onSubmit={e => void phoneForm.handleSubmit(handleSendPhoneCode)(e)}
          className="space-y-4"
        >
          <p className="text-[13px] leading-relaxed text-text-secondary">
            Enter your phone number in international format and we will send you
            a 6-digit SMS code.
          </p>
          <TextField
            label="Phone number"
            type="tel"
            autoComplete="tel"
            placeholder="+16505551234"
            hint="Include country code, e.g. +16505551234."
            error={phoneForm.formState.errors.phoneNumber?.message}
            {...phoneForm.register('phoneNumber')}
          />
          <Button type="submit" variant="primary" fullWidth loading={busy}>
            Send code
          </Button>
          <p className="text-center text-[13px]">
            <TextLink onClick={() => switchStep('sign-in')}>
              Back to sign in
            </TextLink>
          </p>
          <SkipLink onClick={skipAuthModal} />
        </form>
      ) : (
        <form
          noValidate
          onSubmit={e => void otpForm.handleSubmit(handleVerifyPhoneOtp)(e)}
          className="space-y-4"
        >
          <div className="flex items-start gap-3 rounded-lg border border-border-subtle bg-bg-elevated p-3.5">
            <Icon
              name="phone"
              size={18}
              className="mt-0.5 text-text-secondary"
            />
            <p className="text-[13px] leading-relaxed text-text-secondary">
              Enter the 6-digit code sent to{' '}
              <span className="font-medium text-text-primary">
                {pendingPhone}
              </span>
              .
            </p>
          </div>
          <TextField
            label="Verification code"
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            placeholder="123456"
            error={otpForm.formState.errors.code?.message}
            {...otpForm.register('code')}
          />
          <div className="space-y-2">
            <Button type="submit" variant="primary" fullWidth loading={busy}>
              Verify and continue
            </Button>
            <Button
              type="button"
              variant="ghost"
              fullWidth
              disabled={busy}
              onClick={() => void handleResendPhoneCode()}
            >
              Resend code
            </Button>
          </div>
          <p className="text-center text-[13px]">
            <TextLink
              onClick={() => {
                setConfirmationResult(null);
                setError(null);
                setNotice(null);
                clearRecaptcha();
                otpForm.reset({ code: '' });
              }}
            >
              Change phone number
            </TextLink>
          </p>
        </form>
      )}
    </div>
  );
}
