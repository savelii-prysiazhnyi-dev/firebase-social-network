import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import {
  type CompleteProfileFormValues,
  completeProfileSchema,
  type ForgotPasswordFormValues,
  forgotPasswordSchema,
  type PhoneNumberFormValues,
  phoneNumberSchema,
  type SignInFormValues,
  signInSchema,
  type SignUpFormValues,
  signUpSchema,
} from '../schemas';

// Keep drafts available across step changes and modal close/reopen.
export function useAuthForms() {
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

  return { signInForm, signUpForm, forgotForm, completeProfileForm, phoneForm };
}
