import {
  getAdditionalUserInfo,
  GoogleAuthProvider,
  signInWithPopup,
} from 'firebase/auth';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Alert } from '../../../components/ui/Alert';
import { Button } from '../../../components/ui/Button';
import { GoogleMark, Icon } from '../../../components/ui/Icon';
import { LogoMark } from '../../../components/ui/Logo';
import { Modal } from '../../../components/ui/Modal';
import { auth } from '../../../lib/firebase';
import { syncUserProfile } from '../api';
import { useAuth } from '../hooks';
import { useAuthForms } from '../hooks/useAuthForms';
import { formatAuthError } from '../lib/firebase-auth-errors';
import type { AuthModalStep, UserProfile } from '../types';
import type { AuthStepActions } from './auth-step-actions';
import { CompleteProfileStep } from './CompleteProfileStep';
import { ForgotPasswordStep } from './ForgotPasswordStep';
import { PhoneAuthStep } from './PhoneAuthStep';
import { SignInStep } from './SignInStep';
import { SignUpStep } from './SignUpStep';
import { VerifyEmailStep } from './VerifyEmailStep';

const TITLES: Record<AuthModalStep, string> = {
  'sign-in': 'Welcome back',
  'sign-up': 'Create your account',
  'phone-auth': 'Sign in with phone',
  'forgot-password': 'Reset your password',
  'verify-email': 'Check your inbox',
  'complete-profile': 'Finish your profile',
};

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
    profile,
    authModalOpen,
    authModalStep,
    authModalPrompt,
    skipAuthModal,
    closeAuthModal,
    setAuthModalStep,
    refreshProfile,
  } = useAuth();
  const [lastEmail, setLastEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const profileSeededRef = useRef(false);
  const { signInForm, signUpForm, forgotForm, completeProfileForm, phoneForm } =
    useAuthForms();

  useEffect(() => {
    setError(null);
    setNotice(null);
    if (authModalStep !== 'complete-profile') {
      profileSeededRef.current = false;
    }
  }, [authModalStep, authModalOpen]);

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

  const finishProviderSignIn = (
    isNewUser: boolean,
    synced: UserProfile,
    provider: 'google' | 'phone',
  ) => {
    if (!isNewUser) {
      closeAuthModal();
      return;
    }
    const isPhonePlaceholder =
      provider === 'phone' &&
      !synced.email &&
      !synced.lastName &&
      !synced.bio &&
      synced.firstName === 'User';
    completeProfileForm.reset({
      firstName: isPhonePlaceholder ? '' : synced.firstName,
      lastName: synced.lastName,
      bio: synced.bio,
    });
    profileSeededRef.current = true;
    setAuthModalStep('complete-profile');
  };

  const handleGoogle = () =>
    run(async () => {
      const cred = await signInWithPopup(auth, new GoogleAuthProvider());
      const isNewUser = getAdditionalUserInfo(cred)?.isNewUser === true;
      const synced = await syncUserProfile({});
      await refreshProfile();
      finishProviderSignIn(isNewUser, synced, 'google');
    });

  const actions: AuthStepActions = {
    busy,
    run,
    switchStep,
    setLastEmail,
    setNotice,
    setError,
  };
  const canDismiss = authModalStep !== 'verify-email';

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

      {authModalStep === 'sign-in' && (
        <SignInStep signInForm={signInForm} actions={actions} />
      )}
      {authModalStep === 'sign-up' && (
        <SignUpStep signUpForm={signUpForm} actions={actions} />
      )}
      {authModalStep === 'phone-auth' && (
        <PhoneAuthStep
          phoneForm={phoneForm}
          actions={actions}
          onSignedIn={(isNewUser, synced) =>
            finishProviderSignIn(isNewUser, synced, 'phone')
          }
        />
      )}
      {authModalStep === 'forgot-password' && (
        <ForgotPasswordStep forgotForm={forgotForm} actions={actions} />
      )}
      {authModalStep === 'verify-email' && (
        <VerifyEmailStep lastEmail={lastEmail} actions={actions} />
      )}
      {authModalStep === 'complete-profile' && (
        <CompleteProfileStep
          completeProfileForm={completeProfileForm}
          actions={actions}
          avatarBusy={avatarBusy}
          setAvatarBusy={setAvatarBusy}
        />
      )}
    </Modal>
  );
}
