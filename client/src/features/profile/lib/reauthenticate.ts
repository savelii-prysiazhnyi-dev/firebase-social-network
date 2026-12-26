import {
  type ConfirmationResult,
  type User,
  EmailAuthProvider,
  GoogleAuthProvider,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
} from 'firebase/auth';

export function reauthenticateWithPassword(
  user: User,
  email: string,
  password: string,
) {
  return reauthenticateWithCredential(
    user,
    EmailAuthProvider.credential(email, password),
  );
}

export async function reauthenticateForDeletion(
  user: User,
  providers: { password: boolean; google: boolean; phone: boolean },
  credentials: {
    password: string;
    confirmation: ConfirmationResult | null;
    otpCode: string;
  },
): Promise<string | undefined> {
  if (providers.password && user.email) {
    if (!credentials.password)
      return 'Please enter your current password to confirm.';
    await reauthenticateWithPassword(user, user.email, credentials.password);
  } else if (providers.google) {
    const provider = new GoogleAuthProvider();
    if (user.email) {
      provider.setCustomParameters({ login_hint: user.email });
    }
    await reauthenticateWithPopup(user, provider);
  } else if (providers.phone) {
    if (!credentials.confirmation) return 'Request a verification code first.';
    const code = credentials.otpCode.trim();
    if (!/^\d{6}$/.test(code)) return 'Enter the 6-digit verification code.';
    await credentials.confirmation.confirm(code);
  } else {
    return 'Unable to verify your sign-in provider. Please sign out and sign in again before deleting your account.';
  }
}
