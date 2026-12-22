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
import { setUserOffline } from '../realtime/presence';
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
  signOut: () => Promise<void>;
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

function isUserVerified(user: User | null): boolean {
  if (!user) return false;
  if (user.emailVerified) return true;
  return Boolean(
    user.phoneNumber &&
    user.providerData.some(provider => provider.providerId === 'phone'),
  );
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [, setUserVersion] = useState(0);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authModalStep, setAuthModalStep] = useState<AuthModalStep>('sign-in');
  const [authModalPrompt, setAuthModalPrompt] = useState<string | null>(null);
  const [initialGuestCheckDone, setInitialGuestCheckDone] = useState(false);
  const prevUidRef = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, user => {
      const nextUid = user?.uid ?? null;
      if (prevUidRef.current !== undefined && prevUidRef.current !== nextUid) {
        queryClient.removeQueries({ type: 'inactive' });
        void queryClient.resetQueries();
      }
      prevUidRef.current = nextUid;
      setFirebaseUser(user);
      setIsAuthLoading(false);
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
    } else if (firebaseUser && !isUserVerified(firebaseUser)) {
      setAuthModalStep('verify-email');
      setAuthModalPrompt(null);
      setAuthModalOpen(true);
    }
  }, [firebaseUser, isAuthLoading, initialGuestCheckDone]);

  const isVerified = isUserVerified(firebaseUser);

  usePresenceSync(firebaseUser?.uid ?? null);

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
      if (!firebaseUser) {
        openAuthModal('sign-in', prompt);
        return false;
      }
      if (!isUserVerified(firebaseUser)) {
        openAuthModal('verify-email', 'Please verify your email to continue.');
        return false;
      }
      return true;
    },
    [firebaseUser, openAuthModal],
  );

  const refreshAuthUser = useCallback(async (): Promise<User | null> => {
    if (!auth.currentUser) return null;
    await auth.currentUser.reload();
    await auth.currentUser.getIdToken(true);
    const refreshed = auth.currentUser;
    setFirebaseUser(refreshed);
    setUserVersion(v => v + 1);
    return refreshed;
  }, []);

  const refreshProfile = useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: MY_PROFILE_QUERY_KEY });
  }, [queryClient]);

  const signOut = useCallback(async () => {
    markSkippedGuestModal();
    if (auth.currentUser?.uid) {
      await setUserOffline(auth.currentUser.uid);
    }
    await firebaseSignOut(auth);
    queryClient.removeQueries({ type: 'inactive' });
    void queryClient.resetQueries();
    setAuthModalOpen(false);
  }, [queryClient]);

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
