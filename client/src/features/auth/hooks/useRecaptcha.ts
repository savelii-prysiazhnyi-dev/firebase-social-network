import { RecaptchaVerifier } from 'firebase/auth';
import { useCallback, useEffect, useRef } from 'react';
import { auth } from '../../../lib/firebase';

export function useRecaptcha() {
  const recaptchaRef = useRef<RecaptchaVerifier | null>(null);
  const recaptchaContainerRef = useRef<HTMLDivElement | null>(null);

  const clearRecaptcha = useCallback(() => {
    try {
      recaptchaRef.current?.clear();
    } catch {
      // The widget may already have been detached.
    }
    recaptchaRef.current = null;
    recaptchaContainerRef.current?.replaceChildren();
  }, []);

  useEffect(() => clearRecaptcha, [clearRecaptcha]);

  const createRecaptchaVerifier = () => {
    clearRecaptcha();
    const host = recaptchaContainerRef.current;
    if (!host) throw new Error('reCAPTCHA container is not mounted');

    // Google tracks rendered elements even after a verifier is cleared.
    const mount = document.createElement('div');
    host.appendChild(mount);
    const verifier = new RecaptchaVerifier(auth, mount, { size: 'invisible' });
    recaptchaRef.current = verifier;
    return verifier;
  };

  return { recaptchaContainerRef, clearRecaptcha, createRecaptchaVerifier };
}
