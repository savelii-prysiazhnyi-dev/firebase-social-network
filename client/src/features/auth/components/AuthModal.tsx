import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import { type FormEvent, useEffect, useState } from 'react';
import { Alert } from '../../../components/ui/Alert';
import { Modal } from '../../../components/ui/Modal';
import { Spinner } from '../../../components/ui/Spinner';
import { apiClient } from '../../../lib/api';
import { auth } from '../../../lib/firebase';
import { syncUserProfile } from '../api';
import { useAuth } from '../hooks';
import { formatAuthError } from '../lib/firebase-auth-errors';
import type { UserProfile } from '../types';

const inputClasses =
  'w-full rounded-xl border border-border-subtle bg-bg-elevated px-3.5 py-2.5 text-sm text-text-primary placeholder:text-text-muted transition focus:border-border-strong focus:ring-2 focus:ring-accent-primary/40 focus:outline-none';

const labelClasses = 'mb-1.5 block text-xs font-medium text-text-secondary';

const primaryBtnClasses =
  'flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-accent-primary px-4 py-2.5 text-sm font-medium text-white transition hover:bg-accent-primary-hover disabled:cursor-not-allowed disabled:opacity-60 focus-visible:ring-2 focus-visible:ring-accent-primary focus-visible:outline-none';

const secondaryBtnClasses =
  'flex min-h-11 w-full items-center justify-center gap-2.5 rounded-xl border border-border-strong bg-bg-elevated px-4 py-2.5 text-sm font-medium text-text-primary transition hover:bg-bg-hover disabled:cursor-not-allowed disabled:opacity-60 focus-visible:ring-2 focus-visible:ring-accent-primary focus-visible:outline-none';

export function AuthModal() {
  const {
    firebaseUser,
    profile,
    authModalOpen,
    authModalStep,
    authModalPrompt,
    closeAuthModal,
    skipAuthModal,
    setAuthModalStep,
    refreshAuthUser,
    refreshProfile,
    signOut,
  } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [bio, setBio] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    setError(null);
    setNotice(null);
  }, [authModalStep, authModalOpen]);

  useEffect(() => {
    if (authModalStep === 'complete-profile' && profile) {
      setFirstName(prev => prev || profile.firstName);
      setLastName(prev => prev || profile.lastName);
      setBio(prev => prev || profile.bio);
    }
  }, [authModalStep, profile]);

  const handleGoogleSignIn = async () => {
    setBusy(true);
    setError(null);
    try {
      const provider = new GoogleAuthProvider();
      await signInWithPopup(auth, provider);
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
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSignIn = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const cred = await signInWithEmailAndPassword(
        auth,
        email.trim(),
        password,
      );
      if (!cred.user.emailVerified) {
        setAuthModalStep('verify-email');
      } else {
        await syncUserProfile({});
        await refreshProfile();
        closeAuthModal();
      }
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleSignUp = async (e: FormEvent) => {
    e.preventDefault();
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const cred = await createUserWithEmailAndPassword(
        auth,
        email.trim(),
        password,
      );
      const displayName = [firstName.trim(), lastName.trim()]
        .filter(Boolean)
        .join(' ');
      if (displayName) {
        await updateProfile(cred.user, { displayName });
      }
      await sendEmailVerification(cred.user);
      setAuthModalStep('verify-email');
      setNotice(
        'Verification email sent! Check your inbox (or emulator logs).',
      );
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleForgotPassword = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await sendPasswordResetEmail(auth, email.trim());
      setNotice(
        'Password reset link sent. Check your inbox (or emulator logs).',
      );
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleCheckVerification = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const refreshed = await refreshAuthUser();
      if (refreshed?.emailVerified) {
        const synced = await syncUserProfile({
          firstName: firstName.trim() || undefined,
          lastName: lastName.trim() || undefined,
        });
        await refreshProfile();
        setFirstName(synced.firstName);
        setLastName(synced.lastName);
        setBio(synced.bio);
        setAuthModalStep('complete-profile');
      } else {
        setNotice(
          'Your email is not verified yet. Open the verification link and try again.',
        );
      }
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleResendVerification = async () => {
    if (!auth.currentUser) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await sendEmailVerification(auth.currentUser);
      setNotice('Verification email resent.');
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteProfile = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await apiClient.patch<UserProfile>('/users/me', {
        firstName: firstName.trim() || undefined,
        lastName: lastName.trim(),
        bio: bio.trim(),
      });
      await refreshProfile();
      closeAuthModal();
    } catch (err) {
      setError(formatAuthError(err));
    } finally {
      setBusy(false);
    }
  };

  const canDismiss = authModalStep !== 'verify-email';

  return (
    <Modal
      open={authModalOpen}
      onClose={canDismiss ? skipAuthModal : undefined}
      titleId="auth-modal-title"
    >
      {/* Header */}
      <div className="mb-5 flex items-start justify-between gap-4">
        <div>
          <div className="mb-2 flex items-center gap-2">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-accent-primary/20 text-sm font-bold text-accent-primary">
              C
            </span>
            <span className="text-sm font-semibold tracking-tight text-text-primary">
              Chirp
            </span>
          </div>
          <h2
            id="auth-modal-title"
            className="text-xl font-semibold tracking-tight text-text-primary"
          >
            {authModalStep === 'sign-in' && 'Welcome back'}
            {authModalStep === 'sign-up' && 'Create your account'}
            {authModalStep === 'forgot-password' && 'Reset your password'}
            {authModalStep === 'verify-email' && 'Verify your email'}
            {authModalStep === 'complete-profile' && 'Complete your profile'}
          </h2>
          {authModalPrompt && (
            <p className="mt-1 text-sm text-text-secondary">
              {authModalPrompt}
            </p>
          )}
        </div>
        {canDismiss && (
          <button
            type="button"
            onClick={skipAuthModal}
            aria-label="Close authentication modal"
            className="rounded-lg p-1.5 text-text-muted transition hover:bg-bg-hover hover:text-text-primary focus-visible:ring-2 focus-visible:ring-accent-primary focus-visible:outline-none"
          >
            ✕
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

      {/* SIGN IN */}
      {authModalStep === 'sign-in' && (
        <div className="space-y-4">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleGoogleSignIn()}
            className={secondaryBtnClasses}
          >
            <span>Continue with Google</span>
          </button>

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-border-subtle" />
            <span className="mx-3 text-xs text-text-muted">or with email</span>
            <div className="flex-grow border-t border-border-subtle" />
          </div>

          <form onSubmit={e => void handleSignIn(e)} className="space-y-3.5">
            <div>
              <label htmlFor="signin-email" className={labelClasses}>
                Email
              </label>
              <input
                id="signin-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="you@example.com"
                className={inputClasses}
              />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <label
                  htmlFor="signin-password"
                  className="text-xs font-medium text-text-secondary"
                >
                  Password
                </label>
                <button
                  type="button"
                  onClick={() => setAuthModalStep('forgot-password')}
                  className="text-xs text-accent-primary hover:underline focus-visible:outline-none"
                >
                  Forgot password?
                </button>
              </div>
              <input
                id="signin-password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="••••••••"
                className={inputClasses}
              />
            </div>

            <button type="submit" disabled={busy} className={primaryBtnClasses}>
              {busy ? <Spinner size="sm" label="Signing in" /> : 'Sign in'}
            </button>
          </form>

          <p className="text-center text-sm text-text-secondary">
            New to Chirp?{' '}
            <button
              type="button"
              onClick={() => setAuthModalStep('sign-up')}
              className="font-medium text-accent-primary hover:underline"
            >
              Create an account
            </button>
          </p>

          <div className="pt-1 text-center">
            <button
              type="button"
              onClick={skipAuthModal}
              className="cursor-pointer text-xs text-text-muted underline transition hover:text-text-secondary focus-visible:outline-none"
            >
              Skip for now
            </button>
          </div>
        </div>
      )}

      {/* SIGN UP */}
      {authModalStep === 'sign-up' && (
        <div className="space-y-4">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleGoogleSignIn()}
            className={secondaryBtnClasses}
          >
            <span>Continue with Google</span>
          </button>

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-border-subtle" />
            <span className="mx-3 text-xs text-text-muted">or register</span>
            <div className="flex-grow border-t border-border-subtle" />
          </div>

          <form onSubmit={e => void handleSignUp(e)} className="space-y-3.5">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="signup-first" className={labelClasses}>
                  First name
                </label>
                <input
                  id="signup-first"
                  type="text"
                  required
                  maxLength={60}
                  value={firstName}
                  onChange={e => setFirstName(e.target.value)}
                  placeholder="Bobby"
                  className={inputClasses}
                />
              </div>
              <div>
                <label htmlFor="signup-last" className={labelClasses}>
                  Last name
                </label>
                <input
                  id="signup-last"
                  type="text"
                  maxLength={60}
                  value={lastName}
                  onChange={e => setLastName(e.target.value)}
                  placeholder="Crown"
                  className={inputClasses}
                />
              </div>
            </div>

            <div>
              <label htmlFor="signup-email" className={labelClasses}>
                Email
              </label>
              <input
                id="signup-email"
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="you@example.com"
                className={inputClasses}
              />
            </div>

            <div>
              <label htmlFor="signup-password" className={labelClasses}>
                Password
              </label>
              <input
                id="signup-password"
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                value={password}
                onChange={e => setPassword(e.target.value)}
                placeholder="At least 6 characters"
                className={inputClasses}
              />
            </div>

            <div>
              <label htmlFor="signup-confirm" className={labelClasses}>
                Confirm password
              </label>
              <input
                id="signup-confirm"
                type="password"
                required
                minLength={6}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={e => setConfirmPassword(e.target.value)}
                placeholder="Repeat password"
                className={inputClasses}
              />
            </div>

            <button type="submit" disabled={busy} className={primaryBtnClasses}>
              {busy ? (
                <Spinner size="sm" label="Creating account" />
              ) : (
                'Register'
              )}
            </button>
          </form>

          <p className="text-center text-sm text-text-secondary">
            Already have an account?{' '}
            <button
              type="button"
              onClick={() => setAuthModalStep('sign-in')}
              className="font-medium text-accent-primary hover:underline"
            >
              Sign in
            </button>
          </p>

          <div className="pt-1 text-center">
            <button
              type="button"
              onClick={skipAuthModal}
              className="cursor-pointer text-xs text-text-muted underline transition hover:text-text-secondary focus-visible:outline-none"
            >
              Skip for now
            </button>
          </div>
        </div>
      )}

      {/* FORGOT PASSWORD */}
      {authModalStep === 'forgot-password' && (
        <form
          onSubmit={e => void handleForgotPassword(e)}
          className="space-y-4"
        >
          <p className="text-sm text-text-secondary">
            Enter your email address and we&apos;ll send you a link to reset
            your password.
          </p>
          <div>
            <label htmlFor="reset-email" className={labelClasses}>
              Email
            </label>
            <input
              id="reset-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="you@example.com"
              className={inputClasses}
            />
          </div>
          <button type="submit" disabled={busy} className={primaryBtnClasses}>
            {busy ? <Spinner size="sm" label="Sending" /> : 'Send reset link'}
          </button>
          <div className="text-center">
            <button
              type="button"
              onClick={() => setAuthModalStep('sign-in')}
              className="text-sm text-accent-primary hover:underline"
            >
              Back to sign in
            </button>
          </div>
        </form>
      )}

      {/* VERIFY EMAIL */}
      {authModalStep === 'verify-email' && (
        <div className="space-y-4">
          <p className="text-sm leading-relaxed text-text-secondary">
            We sent a verification link to{' '}
            <span className="font-medium text-text-primary">
              {firebaseUser?.email ?? email}
            </span>
            . Open that link, then click below to continue.
          </p>

          <button
            type="button"
            disabled={busy}
            onClick={() => void handleCheckVerification()}
            className={primaryBtnClasses}
          >
            {busy ? (
              <Spinner size="sm" label="Checking verification" />
            ) : (
              "I've verified my email"
            )}
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => void handleResendVerification()}
            className={secondaryBtnClasses}
          >
            Resend verification email
          </button>

          <div className="pt-1 text-center">
            <button
              type="button"
              onClick={() => void signOut()}
              className="cursor-pointer text-xs text-text-muted underline transition hover:text-text-secondary"
            >
              Sign out and browse as guest
            </button>
          </div>
        </div>
      )}

      {/* COMPLETE PROFILE */}
      {authModalStep === 'complete-profile' && (
        <form
          onSubmit={e => void handleCompleteProfile(e)}
          className="space-y-4"
        >
          <p className="text-sm text-text-secondary">
            Add a few details so people recognize you on Chirp. You can always
            upload a photo or update this later in Settings.
          </p>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="onboard-first" className={labelClasses}>
                First name
              </label>
              <input
                id="onboard-first"
                type="text"
                required
                maxLength={60}
                value={firstName}
                onChange={e => setFirstName(e.target.value)}
                className={inputClasses}
              />
            </div>
            <div>
              <label htmlFor="onboard-last" className={labelClasses}>
                Last name
              </label>
              <input
                id="onboard-last"
                type="text"
                maxLength={60}
                value={lastName}
                onChange={e => setLastName(e.target.value)}
                className={inputClasses}
              />
            </div>
          </div>

          <div>
            <label htmlFor="onboard-bio" className={labelClasses}>
              Bio
            </label>
            <textarea
              id="onboard-bio"
              rows={3}
              maxLength={280}
              value={bio}
              onChange={e => setBio(e.target.value)}
              placeholder="Tell people a bit about yourself..."
              className={inputClasses}
            />
          </div>

          <button type="submit" disabled={busy} className={primaryBtnClasses}>
            {busy ? (
              <Spinner size="sm" label="Saving profile" />
            ) : (
              'Save & continue'
            )}
          </button>

          <div className="pt-1 text-center">
            <button
              type="button"
              onClick={skipAuthModal}
              className="cursor-pointer text-xs text-text-muted underline transition hover:text-text-secondary focus-visible:outline-none"
            >
              Skip for now
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
