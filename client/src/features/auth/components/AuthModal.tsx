import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
} from 'firebase/auth';
import {
  type ChangeEvent,
  type FormEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from 'react';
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
import type { AuthModalStep } from '../types';

const TITLES: Record<AuthModalStep, string> = {
  'sign-in': 'Welcome back',
  'sign-up': 'Create your account',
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

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [bio, setBio] = useState('');
  const [busy, setBusy] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setError(null);
    setNotice(null);
  }, [authModalStep, authModalOpen]);

  useEffect(() => {
    if (authModalStep === 'complete-profile' && profile) {
      // Email sign-ups get a placeholder first name derived from the address;
      // start those users with an empty field instead of "jane.doe42".
      const derived = profile.email?.split('@')[0]?.slice(0, 60);
      const isPlaceholderName =
        !profile.lastName && !profile.bio && profile.firstName === derived;
      setFirstName(
        prev => prev || (isPlaceholderName ? '' : profile.firstName),
      );
      setLastName(prev => prev || profile.lastName);
      setBio(prev => prev || profile.bio);
    }
  }, [authModalStep, profile]);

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
      await signInWithPopup(auth, new GoogleAuthProvider());
      const synced = await syncUserProfile({});
      await refreshProfile();
      setFirstName(synced.firstName);
      setLastName(synced.lastName);
      setBio(synced.bio);
      if (authModalStep === 'sign-up' || !synced.bio) {
        setAuthModalStep('complete-profile');
      } else {
        closeAuthModal();
      }
    });

  const handleSignIn = (e: FormEvent) => {
    e.preventDefault();
    return run(async () => {
      const cred = await signInWithEmailAndPassword(
        auth,
        email.trim(),
        password,
      );
      if (!cred.user.emailVerified) {
        setAuthModalStep('verify-email');
        return;
      }
      await syncUserProfile({});
      await refreshProfile();
      closeAuthModal();
    });
  };

  const handleSignUp = (e: FormEvent) => {
    e.preventDefault();
    return run(async () => {
      const cred = await createUserWithEmailAndPassword(
        auth,
        email.trim(),
        password,
      );
      await sendEmailVerification(cred.user);
      setAuthModalStep('verify-email');
    });
  };

  const handleForgot = (e: FormEvent) => {
    e.preventDefault();
    return run(async () => {
      await sendPasswordResetEmail(auth, email.trim());
      setNotice(
        'If an account exists for that email, a reset link is on its way.',
      );
    });
  };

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

  const handleCompleteProfile = (e: FormEvent) => {
    e.preventDefault();
    return run(async () => {
      await updateMyProfile({
        firstName: firstName.trim() || undefined,
        lastName: lastName.trim(),
        bio: bio.trim(),
      });
      await refreshProfile();
      closeAuthModal();
    });
  };

  const canDismiss = authModalStep !== 'verify-email';
  const profileName =
    [firstName, lastName].filter(Boolean).join(' ') ||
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
          <Button
            fullWidth
            disabled={busy}
            onClick={() => void handleGoogle()}
            icon={<GoogleMark />}
          >
            Continue with Google
          </Button>
          <Divider>or</Divider>
        </>
      )}

      {authModalStep === 'sign-in' && (
        <>
          <form onSubmit={e => void handleSignIn(e)} className="space-y-3.5">
            <TextField
              label="Email"
              type="email"
              required
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={e => setEmail(e.target.value)}
            />
            <PasswordField
              label="Password"
              required
              autoComplete="current-password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              action={
                <button
                  type="button"
                  onClick={() => setAuthModalStep('forgot-password')}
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
            <TextLink onClick={() => setAuthModalStep('sign-up')}>
              Create an account
            </TextLink>
          </p>
          <SkipLink onClick={skipAuthModal} />
        </>
      )}

      {authModalStep === 'sign-up' && (
        <>
          <form onSubmit={e => void handleSignUp(e)} className="space-y-3.5">
            <TextField
              label="Email"
              type="email"
              required
              autoComplete="email"
              placeholder="you@example.com"
              value={email}
              onChange={e => setEmail(e.target.value)}
            />
            <PasswordField
              label="Password"
              required
              minLength={6}
              autoComplete="new-password"
              hint="At least 6 characters."
              value={password}
              onChange={e => setPassword(e.target.value)}
            />
            <Button type="submit" variant="primary" fullWidth loading={busy}>
              Create account
            </Button>
          </form>
          <p className="mt-5 text-center text-[13px] text-text-muted">
            Already have an account?{' '}
            <TextLink onClick={() => setAuthModalStep('sign-in')}>
              Sign in
            </TextLink>
          </p>
          <SkipLink onClick={skipAuthModal} />
        </>
      )}

      {authModalStep === 'forgot-password' && (
        <form onSubmit={e => void handleForgot(e)} className="space-y-4">
          <p className="text-[13px] leading-relaxed text-text-secondary">
            Enter the email you signed up with and we will send you a link to
            choose a new password.
          </p>
          <TextField
            label="Email"
            type="email"
            required
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={e => setEmail(e.target.value)}
          />
          <Button type="submit" variant="primary" fullWidth loading={busy}>
            Send reset link
          </Button>
          <p className="text-center text-[13px]">
            <TextLink onClick={() => setAuthModalStep('sign-in')}>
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
                {firebaseUser?.email ?? email}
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
          onSubmit={e => void handleCompleteProfile(e)}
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
              required
              maxLength={60}
              autoComplete="given-name"
              value={firstName}
              onChange={e => setFirstName(e.target.value)}
            />
            <TextField
              label="Last name"
              maxLength={60}
              autoComplete="family-name"
              value={lastName}
              onChange={e => setLastName(e.target.value)}
            />
          </div>
          <TextAreaField
            label="Bio"
            rows={3}
            maxLength={280}
            placeholder="A line or two about you"
            value={bio}
            onChange={e => setBio(e.target.value)}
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
