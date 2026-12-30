import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  onAuthStateChanged,
  signOut as firebaseSignOut,
  type User,
} from 'firebase/auth';
import {
  createContext,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { auth } from '../../lib/firebase';
import { usePresenceSync } from '../realtime/hooks';
import {
  cancelPresenceOnDisconnect,
  setUserOffline,
} from '../realtime/presence';
import { getMyProfile } from './api';
import type { AuthModalStep, UserProfile } from './types';

const GUEST_SKIP_STORAGE_KEY = 'chirp:guest-auth-skipped';
export const MY_PROFILE_QUERY_KEY = ['users', 'me'] as const;

export interface AuthContextValue {
  firebaseUser: User | null;
  profile: UserProfile | null;
  isAuthLoading: boolean;
  isProfileLoading: boolean;
  isVerified: boolean;
  isPasswordProvider: boolean;
  authModalOpen: boolean;
  authModalStep: AuthModalStep;
  authModalPrompt: string | null;
  openAuthModal: (step?: AuthModalStep, prompt?: string | null) => void;
  closeAuthModal: () => void;
  skipAuthModal: () => void;
  setAuthModalStep: (step: AuthModalStep) => void;
  requireVerifiedAuth: (prompt?: string) => boolean;
  refreshAuthUser: () => Promise<User | null>;
  refreshProfile: () => Promise<void>;
  signOut: (options?: { skipOfflineWrite?: boolean }) => Promise<void>;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

function hasSkippedGuestModal(): boolean {
  try {
    return sessionStorage.getItem(GUEST_SKIP_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function markSkippedGuestModal(): void {
  try {
    sessionStorage.setItem(GUEST_SKIP_STORAGE_KEY, '1');
  } catch {
    // Ignore storage errors in restricted browsing modes.
  }
}

async function resolveUserVerified(
  user: User | null,
  forceRefresh = false,
): Promise<boolean> {
  if (!user) return false;
  try {
    const tokenResult = await user.getIdTokenResult(forceRefresh);
    if (tokenResult.claims.email_verified === true) {
      return true;
    }
    return Boolean(
      tokenResult.signInProvider === 'phone' &&
      typeof tokenResult.claims.phone_number === 'string' &&
      tokenResult.claims.phone_number.length > 0,
    );
  } catch {
    return user.emailVerified;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [isVerified, setIsVerified] = useState(false);
  const [, setUserVersion] = useState(0);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalStep, setAuthModalStep] = useState<AuthModalStep>('sign-in');
  const [authModalPrompt, setAuthModalPrompt] = useState<string | null>(null);
  const [initialGuestCheckDone, setInitialGuestCheckDone] = useState(false);
  const prevUidRef = useRef<string | null | undefined>(undefined);
  const authGenRef = useRef(0);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, user => {
      const generation = ++authGenRef.current;
      const nextUid = user?.uid ?? null;
      const uidChanged =
        prevUidRef.current !== undefined && prevUidRef.current !== nextUid;
      prevUidRef.current = nextUid;

      if (!user) {
        setFirebaseUser(null);
        setIsVerified(false);
        setIsAuthLoading(false);
        if (uidChanged) {
          queryClient.removeQueries({ type: 'inactive' });
          void queryClient.resetQueries();
        }
        return;
      }

      if (uidChanged) setIsAuthLoading(true);
      void resolveUserVerified(user).then(verified => {
        if (authGenRef.current !== generation) return;
        setFirebaseUser(user);
        setIsVerified(verified);
        setIsAuthLoading(false);
        if (uidChanged) {
          queryClient.removeQueries({ type: 'inactive' });
          void queryClient.resetQueries();
        }
      });
    });
    return unsubscribe;
  }, [queryClient]);

  // Show the AuthModal immediately on initial guest visit unless skipped in this tab session.
  useEffect(() => {
    if (isAuthLoading || initialGuestCheckDone) return;
    setInitialGuestCheckDone(true);

    if (!firebaseUser && !hasSkippedGuestModal()) {
      setAuthModalStep('sign-up');
      setAuthModalPrompt(null);
      setAuthModalOpen(true);
    } else if (firebaseUser && !isVerified) {
      setAuthModalStep('verify-email');
      setAuthModalPrompt(null);
      setAuthModalOpen(true);
    }
  }, [firebaseUser, isVerified, isAuthLoading, initialGuestCheckDone]);

  usePresenceSync(isVerified ? (firebaseUser?.uid ?? null) : null);

  const profileQuery = useQuery({
    queryKey: [...MY_PROFILE_QUERY_KEY, firebaseUser?.uid ?? 'anon'],
    queryFn: () => getMyProfile(),
    enabled: Boolean(firebaseUser && isVerified),
  });

  const openAuthModal = useCallback(
    (step: AuthModalStep = 'sign-in', prompt: string | null = null) => {
      setAuthModalStep(step);
      setAuthModalPrompt(prompt);
      setAuthModalOpen(true);
    },
    [],
  );

  const closeAuthModal = useCallback(() => {
    setAuthModalOpen(false);
    setAuthModalPrompt(null);
  }, []);

  const skipAuthModal = useCallback(() => {
    if (!firebaseUser) {
      markSkippedGuestModal();
    }
    setAuthModalOpen(false);
    setAuthModalPrompt(null);
  }, [firebaseUser]);

  const requireVerifiedAuth = useCallback(
    (prompt = 'Sign in to join the conversation'): boolean => {
      if (isAuthLoading || auth.currentUser?.uid !== firebaseUser?.uid)
        return false;
      if (!firebaseUser) {
        openAuthModal('sign-in', prompt);
        return false;
      }
      if (!isVerified) {
        openAuthModal('verify-email', 'Please verify your email to continue.');
        return false;
      }
      return true;
    },
    [firebaseUser, isVerified, isAuthLoading, openAuthModal],
  );

  const refreshAuthUser = useCallback(async (): Promise<User | null> => {
    if (!auth.currentUser) return null;
    await auth.currentUser.reload();
    const verified = await resolveUserVerified(auth.currentUser, true);
    const refreshed = auth.currentUser;
    setFirebaseUser(refreshed);
    setIsVerified(verified);
    setUserVersion(v => v + 1);
    return refreshed;
  }, []);

  const refreshProfile = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: MY_PROFILE_QUERY_KEY });
  }, [queryClient]);

  const signOut = useCallback(
    async (options?: { skipOfflineWrite?: boolean }) => {
      markSkippedGuestModal();
      const uid = auth.currentUser?.uid;
      if (uid) {
        if (options?.skipOfflineWrite) {
          // Offline RTDB acknowledgements must not hold up local sign-out.
          void cancelPresenceOnDisconnect(uid);
        } else {
          await setUserOffline(uid);
        }
      }
      await firebaseSignOut(auth);
      queryClient.removeQueries({ type: 'inactive' });
      void queryClient.resetQueries();
      setAuthModalOpen(false);
    },
    [queryClient],
  );

  const isPasswordProvider = useMemo(() => {
    return Boolean(
      firebaseUser?.providerData.some(p => p.providerId === 'password'),
    );
  }, [firebaseUser]);

  const value = useMemo<AuthContextValue>(
    () => ({
      firebaseUser,
      profile: profileQuery.data ?? null,
      isAuthLoading,
      isProfileLoading: profileQuery.isLoading,
      isVerified,
      isPasswordProvider,
      authModalOpen,
      authModalStep,
      authModalPrompt,
      openAuthModal,
      closeAuthModal,
      skipAuthModal,
      setAuthModalStep,
      requireVerifiedAuth,
      refreshAuthUser,
      refreshProfile,
      signOut,
    }),
    [
      firebaseUser,
      profileQuery.data,
      isAuthLoading,
      profileQuery.isLoading,
      isVerified,
      isPasswordProvider,
      authModalOpen,
      authModalStep,
      authModalPrompt,
      openAuthModal,
      closeAuthModal,
      skipAuthModal,
      requireVerifiedAuth,
      refreshAuthUser,
      refreshProfile,
      signOut,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
