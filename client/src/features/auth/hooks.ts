import { useContext } from 'react';
import { AuthContext, type AuthContextValue } from './AuthContext';

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider');
  }
  return ctx;
}

export function useAuthModal() {
  const {
    authModalOpen,
    authModalStep,
    authModalPrompt,
    openAuthModal,
    closeAuthModal,
    skipAuthModal,
    setAuthModalStep,
    requireVerifiedAuth,
  } = useAuth();

  return {
    authModalOpen,
    authModalStep,
    authModalPrompt,
    openAuthModal,
    closeAuthModal,
    skipAuthModal,
    setAuthModalStep,
    requireVerifiedAuth,
  };
}
