import { signInWithEmailAndPassword } from 'firebase/auth';
import type { UseFormReturn } from 'react-hook-form';
import { Button } from '../../../components/ui/Button';
import { PasswordField, TextField } from '../../../components/ui/TextField';
import { auth } from '../../../lib/firebase';
import { syncUserProfile } from '../api';
import { useAuth } from '../hooks';
import type { SignInFormValues } from '../schemas';
import type { AuthStepActions } from './auth-step-actions';
import { SkipLink, TextLink } from './AuthStepLinks';

export function SignInStep({
  signInForm,
  actions,
}: {
  signInForm: UseFormReturn<SignInFormValues>;
  actions: AuthStepActions;
}) {
  const { busy, run, switchStep, setLastEmail } = actions;
  const { refreshProfile, closeAuthModal, skipAuthModal, setAuthModalStep } =
    useAuth();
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

  return (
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
          onClick={() => switchStep('sign-up', signInForm.getValues('email'))}
        >
          Create an account
        </TextLink>
      </p>
      <SkipLink onClick={skipAuthModal} />
    </>
  );
}
