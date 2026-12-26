import type { AuthModalStep } from '../types';

export interface AuthStepActions {
  busy: boolean;
  run: (task: () => Promise<void>) => Promise<void>;
  switchStep: (step: AuthModalStep, email?: string) => void;
  setLastEmail: (email: string) => void;
  setNotice: (notice: string | null) => void;
  setError: (error: string | null) => void;
}
