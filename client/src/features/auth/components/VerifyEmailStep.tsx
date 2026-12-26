import { sendEmailVerification } from 'firebase/auth';
import { Button } from '../../../components/ui/Button';
import { Icon } from '../../../components/ui/Icon';
import { auth } from '../../../lib/firebase';
import { syncUserProfile } from '../api';
import { useAuth } from '../hooks';
import type { AuthStepActions } from './auth-step-actions';

export function VerifyEmailStep({
  lastEmail,
  actions,
}: {
  lastEmail: string;
  actions: AuthStepActions;
}) {
  const { busy, run, setNotice } = actions;
  const {
    firebaseUser,
    refreshAuthUser,
    refreshProfile,
    setAuthModalStep,
    signOut,
  } = useAuth();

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

  return (
    <div>
      <div className="mb-5 flex items-start gap-3 rounded-lg border border-border-subtle bg-bg-elevated p-3.5">
        <Icon name="mail" size={18} className="mt-0.5 text-text-secondary" />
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
  );
}
