import { initializeApp, getApps } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  setPersistence,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);

function createFirestoreInstance(): Firestore {
  try {
    return initializeFirestore(
      app,
      {
        experimentalAutoDetectLongPolling: true,
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db: Firestore = createFirestoreInstance();
export const auth = getAuth(app);

const googleProvider = new GoogleAuthProvider();
googleProvider.addScope('email');
googleProvider.addScope('profile');
googleProvider.setCustomParameters({ prompt: 'select_account' });

function isInCrossOriginIframe(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function extractAuthErrorCode(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error && typeof error.code === 'string') {
    return error.code;
  }
  const msg = error instanceof Error ? error.message : String(error ?? '');
  const match = msg.match(/auth\/[a-z0-9-]+/i);
  return match ? match[0].toLowerCase() : '';
}

/**
 * Converts Firebase Auth errors into clear, actionable messages (returns null when user simply dismissed the popup).
 */
export function formatFirebaseAuthError(error: unknown, hostname?: string): string | null {
  const code = extractAuthErrorCode(error);
  const host =
    hostname || (typeof window !== 'undefined' ? window.location.hostname : 'this domain');

  switch (code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
    case 'auth/user-cancelled':
      return null;
    case 'auth/popup-blocked':
      return 'Browser blocked the Google Sign-In popup. Allow popups for this site and tap Sign in again.';
    case 'auth/unauthorized-domain':
      return `Google Sign-In requires adding "${host}" to Firebase Console → Authentication → Settings → Authorized domains. Vibex remains open for everyone without signing in.`;
    case 'auth/network-request-failed':
      return 'Network error while reaching Google Sign-In. Check your internet connection and retry.';
    case 'auth/operation-not-allowed':
      return 'Google Sign-In is disabled in Firebase Console → Authentication → Sign-in method.';
    case 'auth/internal-error':
      return 'Google Sign-In encountered a temporary browser error. Allow third-party cookies/popups and retry.';
    default:
      return 'Google Sign-In could not complete. Allow popups or try again.';
  }
}

export function extractUnauthorizedAuthHost(notice: string | null | undefined): string | null {
  if (!notice || !notice.includes('Authorized domains')) return null;
  const match = notice.match(/"([^"]+)"/);
  return match?.[1] ?? null;
}

/**
 * Completes any pending redirect-based Google Sign-In (used on mobile browsers / popup-blocked environments).
 */
export async function completePendingGoogleRedirect(): Promise<User | null> {
  try {
    const result = await getRedirectResult(auth);
    return result?.user ?? null;
  } catch {
    return null;
  }
}

/**
 * Signs in with Google using persistent local session storage.
 * Prefers signInWithPopup (required for iframe previews) and falls back to signInWithRedirect
 * only when popups are blocked in a top-level browser window.
 */
export async function signInWithGoogle(): Promise<User | null> {
  try {
    await setPersistence(auth, browserLocalPersistence);
  } catch {
    // Continue with default persistence in restricted storage environments
  }

  try {
    const result = await signInWithPopup(auth, googleProvider);
    return result.user;
  } catch (error) {
    const code = extractAuthErrorCode(error);
    const shouldFallbackToRedirect =
      !isInCrossOriginIframe() &&
      (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment');

    if (shouldFallbackToRedirect) {
      await signInWithRedirect(auth, googleProvider);
      return null;
    }
    throw error;
  }
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(retried = false): Promise<void> {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return;
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        return;
      }
      if (!retried) {
        await new Promise((resolve) => setTimeout(resolve, 1500));
        return testConnection(true);
      }
      console.error('Please check your Firebase configuration.');
    }
  }
}

void testConnection();
