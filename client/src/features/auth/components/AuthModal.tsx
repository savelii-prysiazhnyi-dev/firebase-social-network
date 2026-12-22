import { zodResolver } from '@hookform/resolvers/zod';
import {
  type ConfirmationResult,
  createUserWithEmailAndPassword,
  getAdditionalUserInfo,
  GoogleAuthProvider,
  RecaptchaVerifier,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signInWithPopup,
} from 'firebase/auth';
import {
  type ChangeEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { Alert } from '../../../components/ui/Alert';
import { Avatar } from '../../../components/ui/Avatar';
import { Button } from '../../../components/ui/Button';
import { GoogleMark, Icon } from '../../../components/ui/Icon';
import { LogoMark } from '../../../components/ui/Logo';
import { Modal } from '../../../components/ui/Modal';
import {
  PasswordField,
  TextAreaField,
  TextField,
} from '../../../components/ui/TextField';
import { auth } from '../../../lib/firebase';
import { updateMyProfile } from '../../profile/api';
import {
  uploadUserAvatar,
  validateAvatarFile,
} from '../../profile/lib/avatar-upload';
import { syncUserProfile } from '../api';
import { useAuth } from '../hooks';
import { formatAuthError } from '../lib/firebase-auth-errors';
import {
  type CompleteProfileFormValues,
  completeProfileSchema,
  type ForgotPasswordFormValues,
  forgotPasswordSchema,
  type PhoneNumberFormValues,
  phoneNumberSchema,
  type PhoneOtpFormValues,
  phoneOtpSchema,
  type SignInFormValues,
  signInSchema,
  type SignUpFormValues,
  signUpSchema,
} from '../schemas';
import type { AuthModalStep } from '../types';

const TITLES: Record<AuthModalStep, string> = {
  'sign-in': 'Welcome back',
  'sign-up': 'Create your account',
  'phone-auth': 'Sign in with phone',
  'forgot-password': 'Reset your password',
  'verify-email': 'Check your inbox',
  'complete-profile': 'Finish your profile',
};

function TextLink({
  children,
  onClick,
}: {
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded font-medium text-text-primary underline decoration-text-muted underline-offset-4 transition-colors hover:decoration-text-primary"
    >
      {children}
    </button>
  );
}

function SkipLink({ onClick }: { onClick: () => void }) {
  return (
    <div className="mt-5 text-center">
      <button
        type="button"
        onClick={onClick}
        className="rounded text-[13px] text-text-muted underline underline-offset-4 transition-colors hover:text-text-secondary"
      >
        Skip for now
      </button>
    </div>
  );
}

function Divider({ children }: { children: ReactNode }) {
  return (
    <div className="my-4 flex items-center gap-3 text-xs text-text-muted">
      <span className="h-px flex-1 bg-border-subtle" />
      {children}
      <span className="h-px flex-1 bg-border-subtle" />
    </div>
  );
}

export function AuthModal() {
  const {
    firebaseUser,
    profile,
    authModalOpen,
    authModalStep,
    authModalPrompt,
    skipAuthModal,
    closeAuthModal,
    setAuthModalStep,
    refreshAuthUser,
    refreshProfile,
    signOut,
  } = useAuth();

  const [lastEmail, setLastEmail] = useState('');
  const [pendingPhone, setPendingPhone] = useState('');
  const [confirmationResult, setConfirmationResult] =
    useState<ConfirmationResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const profileSeededRef = useRef(false);
  const recaptchaRef = useRef<RecaptchaVerifier | null>(null);
  const recaptchaContainerRef = useRef<HTMLDivElement | null>(null);

  const clearRecaptcha = useCallback(() => {
    if (recaptchaRef.current) {
      try {
        recaptchaRef.current.clear();
      } catch {
        // Ignore teardown errors if the container was already unmounted.
      }
      recaptchaRef.current = null;
    }
    if (recaptchaContainerRef.current) {
      recaptchaContainerRef.current.innerHTML = '';
    }
  }, []);

  const createRecaptchaVerifier = (): RecaptchaVerifier => {
    clearRecaptcha();
    const host = recaptchaContainerRef.current;
    if (!host) {
      throw new Error('reCAPTCHA container is not mounted');
    }
    const freshContainer = document.createElement('div');
    host.appendChild(freshContainer);
    const verifier = new RecaptchaVerifier(auth, freshContainer, {
      size: 'invisible',
    });
    recaptchaRef.current = verifier;
    return verifier;
  };

  const signInForm = useForm<SignInFormValues>({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: '', password: '' },
  });

  const signUpForm = useForm<SignUpFormValues>({
    resolver: zodResolver(signUpSchema),
    defaultValues: { email: '', password: '' },
  });

  const forgotForm = useForm<ForgotPasswordFormValues>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  });

  const completeProfileForm = useForm<CompleteProfileFormValues>({
    resolver: zodResolver(completeProfileSchema),
    defaultValues: { firstName: '', lastName: '', bio: '' },
  });

  const phoneForm = useForm<PhoneNumberFormValues>({
    resolver: zodResolver(phoneNumberSchema),
    defaultValues: { phoneNumber: '' },
  });

  const otpForm = useForm<PhoneOtpFormValues>({
    resolver: zodResolver(phoneOtpSchema),
    defaultValues: { code: '' },
  });

  const watchedFirstName = useWatch({
    control: completeProfileForm.control,
    name: 'firstName',
  });
  const watchedLastName = useWatch({
    control: completeProfileForm.control,
    name: 'lastName',
  });

  useEffect(() => {
    setError(null);
    setNotice(null);
    if (authModalStep !== 'complete-profile') {
      profileSeededRef.current = false;
    }
    if (authModalStep !== 'phone-auth' || !authModalOpen) {
      setConfirmationResult(null);
      clearRecaptcha();
    }
  }, [authModalStep, authModalOpen, clearRecaptcha]);

  useEffect(() => clearRecaptcha, [clearRecaptcha]);

  useEffect(() => {
    if (
      authModalStep === 'complete-profile' &&
      profile &&
      !profileSeededRef.current
    ) {
      // Email sign-ups get a placeholder first name derived from the address,
      // and phone sign-ups default to "User"; start those users with an empty field.
      const derived = profile.email?.split('@')[0]?.slice(0, 60);
      const isPlaceholderName =
        !profile.lastName &&
        !profile.bio &&
        (profile.firstName === derived ||
          (!profile.email && profile.firstName === 'User'));
      completeProfileForm.reset({
        firstName: isPlaceholderName ? '' : profile.firstName,
        lastName: profile.lastName,
        bio: profile.bio,
      });
      profileSeededRef.current = true;
    }
  }, [authModalStep, profile, completeProfileForm]);

  const switchStep = (next: AuthModalStep, carryEmail?: string) => {
    const emailToCarry = carryEmail?.trim() ?? lastEmail;
    if (emailToCarry) {
      setLastEmail(emailToCarry);
      if (next === 'sign-in') signInForm.setValue('email', emailToCarry);
      if (next === 'sign-up') signUpForm.setValue('email', emailToCarry);
      if (next === 'forgot-password')
        forgotForm.setValue('email', emailToCarry);
    }
    setAuthModalStep(next);
  };

  const run = async (task: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await task();
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogle = () =>
    run(async () => {
      const cred = await signInWithPopup(auth, new GoogleAuthProvider());
      const isNewUser = getAdditionalUserInfo(cred)?.isNewUser === true;
      const synced = await syncUserProfile({});
      await refreshProfile();
      if (isNewUser) {
        completeProfileForm.reset({
          firstName: synced.firstName,
          lastName: synced.lastName,
          bio: synced.bio,
        });
        profileSeededRef.current = true;
        setAuthModalStep('complete-profile');
      } else {
        closeAuthModal();
      }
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
      if (isNewUser) {
        const isPlaceholder =
          !synced.email &&
          !synced.lastName &&
          !synced.bio &&
          synced.firstName === 'User';
        completeProfileForm.reset({
          firstName: isPlaceholder ? '' : synced.firstName,
          lastName: synced.lastName,
          bio: synced.bio,
        });
        profileSeededRef.current = true;
        setAuthModalStep('complete-profile');
      } else {
        closeAuthModal();
      }
    });

  const handleSignIn = (values: SignInFormValues) =>
    run(async () => {
      setLastEmail(values.email);
      const cred = await signInWithEmailAndPassword(
        auth,
        values.email,
        values.password,
      );
      if (!cred.user.emailVerified) {
        setAuthModalStep('verify-email');
        return;
      }
      await syncUserProfile({});
      await refreshProfile();
      signInForm.reset({ email: values.email, password: '' });
      closeAuthModal();
    });

  const handleSignUp = (values: SignUpFormValues) =>
    run(async () => {
      setLastEmail(values.email);
      const cred = await createUserWithEmailAndPassword(
        auth,
        values.email,
        values.password,
      );
      await sendEmailVerification(cred.user);
      signUpForm.reset({ email: values.email, password: '' });
      setAuthModalStep('verify-email');
    });

  const handleForgot = (values: ForgotPasswordFormValues) =>
    run(async () => {
      setLastEmail(values.email);
      await sendPasswordResetEmail(auth, values.email);
      setNotice(
        'If an account exists for that email, a reset link is on its way.',
      );
    });

  const handleCheckVerification = () =>
    run(async () => {
      const refreshed = await refreshAuthUser();
      if (!refreshed?.emailVerified) {
        setNotice(
          'Not verified yet. Open the link in your email, then try again.',
        );
        return;
      }
      await syncUserProfile({});
      await refreshProfile();
      setAuthModalStep('complete-profile');
    });

  const handleResend = () =>
    run(async () => {
      if (!auth.currentUser) return;
      await sendEmailVerification(auth.currentUser);
      setNotice('Verification email sent again.');
    });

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

  const canDismiss = authModalStep !== 'verify-email';
  const profileName =
    [watchedFirstName, watchedLastName].filter(Boolean).join(' ') ||
    profile?.displayName ||
    'You';

  return (
    <Modal
      open={authModalOpen}
      onClose={canDismiss ? skipAuthModal : undefined}
      titleId="auth-modal-title"
    >
      <div className="mb-6 flex items-start justify-between">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-border-subtle bg-bg-elevated text-text-primary">
            <LogoMark size={22} />
          </span>
          <div>
            <h2
              id="auth-modal-title"
              className="text-[17px] leading-tight font-semibold"
            >
              {TITLES[authModalStep]}
            </h2>
            {authModalPrompt && (
              <p className="mt-0.5 text-[13px] text-text-muted">
                {authModalPrompt}
              </p>
            )}
          </div>
        </div>
        {canDismiss && (
          <button
            type="button"
            onClick={skipAuthModal}
            aria-label="Close"
            className="-mt-1 -mr-1.5 flex h-8 w-8 items-center justify-center rounded-lg text-text-muted transition-colors hover:bg-bg-hover hover:text-text-primary"
          >
            <Icon name="x" size={16} />
          </button>
        )}
      </div>

      {error && (
        <Alert variant="error" className="mb-4">
          {error}
        </Alert>
      )}
      {notice && (
        <Alert variant="info" className="mb-4">
          {notice}
        </Alert>
      )}

      {(authModalStep === 'sign-in' || authModalStep === 'sign-up') && (
        <>
          <div className="space-y-2">
            <Button
              fullWidth
              disabled={busy}
              onClick={() => void handleGoogle()}
              icon={<GoogleMark />}
            >
              Continue with Google
            </Button>
            <Button
              fullWidth
              disabled={busy}
              onClick={() => switchStep('phone-auth')}
              icon={<Icon name="phone" size={16} />}
            >
              Continue with Phone
            </Button>
          </div>
          <Divider>or</Divider>
        </>
      )}

      {authModalStep === 'phone-auth' && (
        <div>
          <div ref={recaptchaContainerRef} />
          {!confirmationResult ? (
            <form
              noValidate
              onSubmit={e =>
                void phoneForm.handleSubmit(handleSendPhoneCode)(e)
              }
              className="space-y-4"
            >
              <p className="text-[13px] leading-relaxed text-text-secondary">
                Enter your phone number in international format and we will send
                you a 6-digit SMS code.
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
                <Button
                  type="submit"
                  variant="primary"
                  fullWidth
                  loading={busy}
                >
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
      )}

      {authModalStep === 'sign-in' && (
        <>
          <form
            noValidate
            onSubmit={e => void signInForm.handleSubmit(handleSignIn)(e)}
            className="space-y-3.5"
          >
            <TextField
              label="Email"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              error={signInForm.formState.errors.email?.message}
              {...signInForm.register('email')}
            />
            <PasswordField
              label="Password"
              autoComplete="current-password"
              error={signInForm.formState.errors.password?.message}
              {...signInForm.register('password')}
              action={
                <button
                  type="button"
                  onClick={() =>
                    switchStep('forgot-password', signInForm.getValues('email'))
                  }
                  className="rounded text-xs text-text-muted transition-colors hover:text-text-primary"
                >
                  Forgot password?
                </button>
              }
            />
            <Button type="submit" variant="primary" fullWidth loading={busy}>
              Sign in
            </Button>
          </form>
          <p className="mt-5 text-center text-[13px] text-text-muted">
            New to Chirp?{' '}
            <TextLink
              onClick={() =>
                switchStep('sign-up', signInForm.getValues('email'))
              }
            >
              Create an account
            </TextLink>
          </p>
          <SkipLink onClick={skipAuthModal} />
        </>
      )}

      {authModalStep === 'sign-up' && (
        <>
          <form
            noValidate
            onSubmit={e => void signUpForm.handleSubmit(handleSignUp)(e)}
            className="space-y-3.5"
          >
            <TextField
              label="Email"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              error={signUpForm.formState.errors.email?.message}
              {...signUpForm.register('email')}
            />
            <PasswordField
              label="Password"
              autoComplete="new-password"
              hint="At least 6 characters."
              error={signUpForm.formState.errors.password?.message}
              {...signUpForm.register('password')}
            />
            <Button type="submit" variant="primary" fullWidth loading={busy}>
              Create account
            </Button>
          </form>
          <p className="mt-5 text-center text-[13px] text-text-muted">
            Already have an account?{' '}
            <TextLink
              onClick={() =>
                switchStep('sign-in', signUpForm.getValues('email'))
              }
            >
              Sign in
            </TextLink>
          </p>
          <SkipLink onClick={skipAuthModal} />
        </>
      )}

      {authModalStep === 'forgot-password' && (
        <form
          noValidate
          onSubmit={e => void forgotForm.handleSubmit(handleForgot)(e)}
          className="space-y-4"
        >
          <p className="text-[13px] leading-relaxed text-text-secondary">
            Enter the email you signed up with and we will send you a link to
            choose a new password.
          </p>
          <TextField
            label="Email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            error={forgotForm.formState.errors.email?.message}
            {...forgotForm.register('email')}
          />
          <Button type="submit" variant="primary" fullWidth loading={busy}>
            Send reset link
          </Button>
          <p className="text-center text-[13px]">
            <TextLink
              onClick={() =>
                switchStep('sign-in', forgotForm.getValues('email'))
              }
            >
              Back to sign in
            </TextLink>
          </p>
        </form>
      )}

      {authModalStep === 'verify-email' && (
        <div>
          <div className="mb-5 flex items-start gap-3 rounded-lg border border-border-subtle bg-bg-elevated p-3.5">
            <Icon
              name="mail"
              size={18}
              className="mt-0.5 text-text-secondary"
            />
            <p className="text-[13px] leading-relaxed text-text-secondary">
              We sent a verification link to{' '}
              <span className="font-medium text-text-primary">
                {firebaseUser?.email ?? lastEmail}
              </span>
              . Open it, then come back here.
            </p>
          </div>
          <div className="space-y-2">
            <Button
              variant="primary"
              fullWidth
              loading={busy}
              onClick={() => void handleCheckVerification()}
            >
              I&apos;ve verified my email
            </Button>
            <Button
              variant="ghost"
              fullWidth
              disabled={busy}
              onClick={() => void handleResend()}
            >
              Resend email
            </Button>
          </div>
          <div className="mt-5 text-center">
            <button
              type="button"
              onClick={() => void signOut()}
              className="rounded text-[13px] text-text-muted underline underline-offset-4 transition-colors hover:text-text-secondary"
            >
              Use a different account
            </button>
          </div>
        </div>
      )}

      {authModalStep === 'complete-profile' && (
        <form
          noValidate
          onSubmit={e =>
            void completeProfileForm.handleSubmit(handleCompleteProfile)(e)
          }
          className="space-y-4"
        >
          <div className="flex items-center gap-4">
            <Avatar
              src={profile?.photoURL ?? firebaseUser?.photoURL}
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
      )}
    </Modal>
  );
}
