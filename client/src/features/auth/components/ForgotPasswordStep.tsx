import { sendPasswordResetEmail } from 'firebase/auth';
import type { UseFormReturn } from 'react-hook-form';
import { Button } from '../../../components/ui/Button';
import { TextField } from '../../../components/ui/TextField';
import { auth } from '../../../lib/firebase';

import type { ForgotPasswordFormValues } from '../schemas';
import type { AuthStepActions } from './auth-step-actions';
import { TextLink } from './AuthStepLinks';

export function ForgotPasswordStep({
  forgotForm,
  actions,
}: {
  forgotForm: UseFormReturn<ForgotPasswordFormValues>;
  actions: AuthStepActions;
}) {
  const { busy, run, switchStep, setLastEmail, setNotice } = actions;
  const handleForgot = (values: ForgotPasswordFormValues) =>
    run(async () => {
      setLastEmail(values.email);
      await sendPasswordResetEmail(auth, values.email);
      setNotice(
        'If an account exists for that email, a reset link is on its way.',
      );
    });

  return (
    <form
      noValidate
      onSubmit={e => void forgotForm.handleSubmit(handleForgot)(e)}
      className="space-y-4"
    >
      <p className="text-[13px] leading-relaxed text-text-secondary">
        Enter the email you signed up with and we will send you a link to choose
        a new password.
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
          onClick={() => switchStep('sign-in', forgotForm.getValues('email'))}
        >
          Back to sign in
        </TextLink>
      </p>
    </form>
  );
}
