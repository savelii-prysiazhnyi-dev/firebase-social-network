import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
} from 'firebase/auth';
import type { UseFormReturn } from 'react-hook-form';
import { Button } from '../../../components/ui/Button';
import { PasswordField, TextField } from '../../../components/ui/TextField';
import { auth } from '../../../lib/firebase';

import { useAuth } from '../hooks';
import type { SignUpFormValues } from '../schemas';
import type { AuthStepActions } from './auth-step-actions';
import { SkipLink, TextLink } from './AuthStepLinks';

export function SignUpStep({
  signUpForm,
  actions,
}: {
  signUpForm: UseFormReturn<SignUpFormValues>;
  actions: AuthStepActions;
}) {
  const { busy, run, switchStep, setLastEmail } = actions;
  const { skipAuthModal, setAuthModalStep } = useAuth();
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

  return (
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
          onClick={() => switchStep('sign-in', signUpForm.getValues('email'))}
        >
          Sign in
        </TextLink>
      </p>
      <SkipLink onClick={skipAuthModal} />
    </>
  );
}
