import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';
import {
  connectDatabaseEmulator,
  type Database,
  getDatabase,
} from 'firebase/database';
import { connectStorageEmulator, getStorage } from 'firebase/storage';

const projectId =
  import.meta.env.VITE_FIREBASE_PROJECT_ID || 'demo-twitter-app';

const databaseURL =
  import.meta.env.VITE_FIREBASE_DATABASE_URL ||
  (projectId.startsWith('demo-')
    ? `https://${projectId}-default-rtdb.firebaseio.com`
    : '');

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || 'demo-api-key',
  authDomain:
    import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ||
    'demo-twitter-app.firebaseapp.com',
  projectId,
  storageBucket:
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET ||
    'demo-twitter-app.appspot.com',
  ...(databaseURL ? { databaseURL } : {}),
  messagingSenderId:
    import.meta.env.VITE_FIREBASE_MESSAGING_SENDER_ID || '000000000000',
  appId:
    import.meta.env.VITE_FIREBASE_APP_ID ||
    '1:000000000000:web:0000000000000000000000',
};

if (import.meta.env.PROD && firebaseConfig.projectId.startsWith('demo-')) {
  throw new Error(
    'Production build cannot use a demo-* Firebase projectId. Set VITE_FIREBASE_PROJECT_ID.',
  );
}

export const firebaseApp = initializeApp(firebaseConfig);
export const auth = getAuth(firebaseApp);
export const storage = getStorage(firebaseApp);
export const rtdb: Database | null = databaseURL
  ? getDatabase(firebaseApp)
  : null;

const isLocalhost =
  typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' ||
    window.location.hostname === '127.0.0.1');

const shouldUseEmulators =
  import.meta.env.DEV &&
  (import.meta.env.VITE_USE_EMULATORS === 'true' ||
    (isLocalhost && firebaseConfig.projectId.startsWith('demo-')));

if (shouldUseEmulators) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectStorageEmulator(storage, '127.0.0.1', 9199);
  if (rtdb) {
    connectDatabaseEmulator(rtdb, '127.0.0.1', 9000);
  }
}
