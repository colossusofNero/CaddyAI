/**
 * Authentication Service
 * Handles user authentication with Firebase Auth
 * Supports email/password and Google Sign-In
 */

import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  OAuthProvider,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  onIdTokenChanged,
  User,
  updateProfile,
  sendPasswordResetEmail,
  sendEmailVerification,
  getAdditionalUserInfo,
} from 'firebase/auth';
import { doc, setDoc, getDoc, updateDoc, serverTimestamp } from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';
import { UserMetadata } from '@/types/user';

/**
 * A social sign-in outcome.
 *
 * `isNewUser` comes from Firebase's `getAdditionalUserInfo`, and is what lets the
 * caller distinguish a genuine account creation from an existing Google/Apple user
 * simply signing in via /signup. Without it, `account_created` over-counts — see
 * lib/analytics/funnelEvents.ts.
 */
export interface SocialSignInResult {
  user: User;
  isNewUser: boolean;
}

/**
 * Sign up with email and password
 */
export async function signUp(
  email: string,
  password: string,
  displayName?: string
): Promise<User> {
  if (!auth) {
    throw new Error('Authentication is not initialized');
  }

  // Step 1: Create the Firebase Auth user — this is the critical step
  let user: User;
  try {
    const userCredential = await createUserWithEmailAndPassword(auth, email, password);
    user = userCredential.user;
  } catch (error: any) {
    console.error('Sign up error (auth):', error);
    throw new Error(getAuthErrorMessage(error.code));
  }

  // Step 2: Non-critical — update profile, send verification, create Firestore doc
  // If any of these fail, the user can still sign in and recover later
  try {
    if (displayName) {
      await updateProfile(user, { displayName });
    }
  } catch (error) {
    console.error('Failed to update profile (non-critical):', error);
  }

  try {
    await sendEmailVerification(user);
  } catch (error) {
    console.error('Failed to send verification email (non-critical):', error);
  }

  try {
    await createUserMetadata(user);
  } catch (error) {
    console.error('Failed to create user metadata (non-critical, will recover on sign-in):', error);
  }

  return user;
}

/**
 * Sign in with email and password
 */
export async function signIn(email: string, password: string): Promise<User> {
  try {
    console.log('[Auth Debug] Starting signIn...');

    if (!auth) {
      throw new Error('Authentication is not initialized');
    }

    const userCredential = await signInWithEmailAndPassword(auth, email, password);
    const user = userCredential.user;
    console.log('[Auth Debug] Sign in successful, user:', user.uid);

    // Recover from zombie state: if user doc doesn't exist, create it now
    if (db) {
      const userDoc = await getDoc(doc(db, 'users', user.uid));
      if (!userDoc.exists()) {
        console.log('[Auth Debug] User doc missing — recovering from partial signup...');
        await createUserMetadata(user);
      } else {
        await updateLastLogin(user.uid);
      }
    }

    return user;
  } catch (error: any) {
    console.error('[Auth Debug] Sign in error:', error.code, error.message);
    throw new Error(getAuthErrorMessage(error.code));
  }
}

/**
 * Sign in with Google
 */
export async function signInWithGoogle(): Promise<SocialSignInResult> {
  try {
    console.log('[Auth Debug] Starting Google sign in...');
    console.log('[Auth Debug] Auth initialized:', !!auth);

    if (!auth) {
      console.error('[Auth Debug] CRITICAL: Firebase Auth is not initialized!');
      throw new Error('Authentication is not initialized');
    }

    console.log('[Auth Debug] Creating Google provider...');
    const provider = new GoogleAuthProvider();
    provider.setCustomParameters({
      prompt: 'select_account'
    });

    console.log('[Auth Debug] Opening Google sign-in popup...');
    const userCredential = await signInWithPopup(auth, provider);
    const user = userCredential.user;
    const isNewUser = getAdditionalUserInfo(userCredential)?.isNewUser ?? false;
    console.log('[Auth Debug] Google sign in successful, user:', user.uid, 'isNewUser:', isNewUser);

    // Check if user metadata exists, create if not
    if (!db) {
      console.error('[Auth Debug] CRITICAL: Firestore is not initialized!');
      throw new Error('Firestore is not initialized');
    }

    console.log('[Auth Debug] Checking user metadata...');
    const userDoc = await getDoc(doc(db, 'users', user.uid));
    if (!userDoc.exists()) {
      console.log('[Auth Debug] Creating new user metadata...');
      await createUserMetadata(user);
    } else {
      console.log('[Auth Debug] Updating last login...');
      await updateLastLogin(user.uid);
    }
    console.log('[Auth Debug] Google sign in complete');

    return { user, isNewUser };
  } catch (error: any) {
    console.error('[Auth Debug] Google sign in error details:', {
      message: error.message,
      code: error.code,
      name: error.name,
      stack: error.stack,
      fullError: error
    });
    throw new Error(getAuthErrorMessage(error.code));
  }
}

/**
 * Sign in with Apple
 */
export async function signInWithApple(): Promise<SocialSignInResult> {
  try {
    console.log('[Auth Debug] Starting Apple sign in...');
    console.log('[Auth Debug] Auth initialized:', !!auth);

    if (!auth) {
      console.error('[Auth Debug] CRITICAL: Firebase Auth is not initialized!');
      throw new Error('Authentication is not initialized');
    }

    console.log('[Auth Debug] Creating Apple provider...');
    const provider = new OAuthProvider('apple.com');
    provider.addScope('email');
    provider.addScope('name');
    provider.setCustomParameters({
      // Optional: specify locale
      locale: 'en'
    });

    console.log('[Auth Debug] Opening Apple sign-in popup...');
    const userCredential = await signInWithPopup(auth, provider);
    const user = userCredential.user;
    const isNewUser = getAdditionalUserInfo(userCredential)?.isNewUser ?? false;
    console.log('[Auth Debug] Apple sign in successful, user:', user.uid, 'isNewUser:', isNewUser);

    // Check if user metadata exists, create if not
    if (!db) {
      console.error('[Auth Debug] CRITICAL: Firestore is not initialized!');
      throw new Error('Firestore is not initialized');
    }

    console.log('[Auth Debug] Checking user metadata...');
    const userDoc = await getDoc(doc(db, 'users', user.uid));
    if (!userDoc.exists()) {
      console.log('[Auth Debug] Creating new user metadata...');
      await createUserMetadata(user);
    } else {
      console.log('[Auth Debug] Updating last login...');
      await updateLastLogin(user.uid);
    }
    console.log('[Auth Debug] Apple sign in complete');

    return { user, isNewUser };
  } catch (error: any) {
    console.error('[Auth Debug] Apple sign in error details:', {
      message: error.message,
      code: error.code,
      name: error.name,
      stack: error.stack,
      fullError: error
    });
    throw new Error(getAuthErrorMessage(error.code));
  }
}

/**
 * Sign out current user
 */
export async function signOut(): Promise<void> {
  try {
    if (!auth) {
      throw new Error('Authentication is not initialized');
    }
    await firebaseSignOut(auth);
  } catch (error: any) {
    console.error('Sign out error:', error);
    throw new Error('Failed to sign out. Please try again.');
  }
}

/**
 * Send password reset email.
 *
 * ## Continue URL
 *
 * Firebase hosts the reset form itself; the `url` in `actionCodeSettings` is where
 * its "Continue" button sends the user afterwards. Passing it explicitly means the
 * landing target lives in code rather than depending on the Firebase Console's
 * default action URL, which cannot be verified from the repo and is easy to leave
 * pointing at the wrong environment after a domain change.
 *
 * We derive it from `window.location.origin`, so the user returns to the same
 * domain they started on — which is necessarily an authorized domain, otherwise
 * Firebase Auth would not be working on that page at all.
 *
 * If Firebase still rejects the continue URL (`auth/unauthorized-continue-uri`,
 * e.g. a preview deployment on an unlisted domain), we retry once without it. A
 * misconfigured continue URL must never be the reason someone cannot recover their
 * password — the email itself matters far more than where the button lands.
 *
 * `handleCodeInApp: false` keeps the hosted flow; we do not implement our own
 * reset-confirmation screen.
 */
export async function resetPassword(email: string, continueUrl?: string): Promise<void> {
  if (!auth) {
    throw new Error('Authentication is not initialized');
  }

  const url =
    continueUrl ??
    (typeof window !== 'undefined' ? `${window.location.origin}/login` : undefined);

  try {
    if (url) {
      await sendPasswordResetEmail(auth, email, { url, handleCodeInApp: false });
    } else {
      await sendPasswordResetEmail(auth, email);
    }
  } catch (error: any) {
    const code = error?.code ?? '';

    if (code === 'auth/unauthorized-continue-uri' || code === 'auth/invalid-continue-uri') {
      console.warn(
        `[Auth] Continue URL "${url}" is not an authorized domain in Firebase Auth — ` +
          'sending the reset email without it. Add the domain under ' +
          'Authentication → Settings → Authorized domains to restore the return link.'
      );
      try {
        await sendPasswordResetEmail(auth, email);
        return;
      } catch (retryError: any) {
        console.error('Password reset error (retry without continue URL):', retryError);
        throw new Error(getAuthErrorMessage(retryError?.code));
      }
    }

    console.error('Password reset error:', error);
    throw new Error(getAuthErrorMessage(code));
  }
}

/**
 * Subscribe to auth state changes.
 *
 * Fires on sign-in and sign-out only. Prefer `onIdTokenChange` when the callback
 * needs to run on token rotation too (e.g. refreshing the middleware cookie).
 */
export function onAuthStateChange(callback: (user: User | null) => void) {
  if (!auth) {
    console.warn('[Auth] Firebase Auth is not initialized');
    return () => {}; // Return no-op unsubscribe function
  }
  return onAuthStateChanged(auth, callback);
}

/**
 * Subscribe to ID token changes.
 *
 * A superset of `onAuthStateChange`: fires on sign-in and sign-out *and* whenever
 * the SDK rotates the ID token (about hourly). Use this anywhere the callback must
 * stay in step with the live token — notably the `auth-token` cookie the Edge
 * middleware reads, which would otherwise lapse mid-session.
 *
 * The callback receives `null` on sign-out, so cookie clearing still happens.
 */
export function onIdTokenChange(callback: (user: User | null) => void) {
  if (!auth) {
    console.warn('[Auth] Firebase Auth is not initialized');
    return () => {}; // Return no-op unsubscribe function
  }
  return onIdTokenChanged(auth, callback);
}

/**
 * Get current user
 */
export function getCurrentUser(): User | null {
  if (!auth) {
    console.warn('[Auth] Firebase Auth is not initialized');
    return null;
  }
  return auth.currentUser;
}

/**
 * Create user metadata document in Firestore
 * Subscription will be created via Stripe checkout (with trial)
 */
async function createUserMetadata(user: User): Promise<void> {
  if (!db) {
    throw new Error('Firestore is not initialized');
  }

  const userMetadata: UserMetadata = {
    userId: user.uid,
    email: user.email,
    displayName: user.displayName,
    photoURL: user.photoURL,
    createdAt: new Date().toISOString(),
    lastLoginAt: new Date().toISOString(),
    onboardingComplete: false,
    profileComplete: false,
    clubsComplete: false,
  };

  // Create user document with metadata only.
  // Subscription fields (subscription, stripeCustomerId, stripePriceId) are
  // managed server-side only — Firestore rules block client writes of those
  // fields. The Stripe checkout flow or Cloud Functions will set them.
  await setDoc(doc(db, 'users', user.uid), {
    ...userMetadata,
    createdAt: serverTimestamp(),
    lastLoginAt: serverTimestamp(),
  });

  console.log(`[Auth] Created user document: ${user.uid}`);
}

/**
 * Update last login timestamp
 */
async function updateLastLogin(userId: string): Promise<void> {
  try {
    if (!db) {
      console.error('Firestore is not initialized');
      return;
    }
    await setDoc(
      doc(db, 'users', userId),
      {
        lastLoginAt: serverTimestamp(),
      },
      { merge: true }
    );
  } catch (error) {
    console.error('Failed to update last login:', error);
    // Don't throw - this is non-critical
  }
}

/**
 * Get user metadata from Firestore
 */
export async function getUserMetadata(userId: string): Promise<UserMetadata | null> {
  try {
    if (!db) {
      console.error('Firestore is not initialized');
      return null;
    }
    const userDoc = await getDoc(doc(db, 'users', userId));

    if (!userDoc.exists()) {
      return null;
    }

    const data = userDoc.data();

    return {
      userId: userDoc.id,
      email: data.email || null,
      displayName: data.displayName || null,
      photoURL: data.photoURL || null,
      createdAt: data.createdAt?.toDate?.()?.toISOString() || data.createdAt,
      lastLoginAt: data.lastLoginAt?.toDate?.()?.toISOString() || data.lastLoginAt,
      onboardingComplete: data.onboardingComplete || false,
      onboardingCompletedAt: data.onboardingCompletedAt || null,
      onboardingSkipped: data.onboardingSkipped || false,
      profileComplete: data.profileComplete || false,
      clubsComplete: data.clubsComplete || false,
    };
  } catch (error) {
    console.error('Failed to get user metadata:', error);
    return null;
  }
}

/**
 * Update setup completion flags on the user document.
 * Call this after profile save, clubs save, or manual "mark complete".
 */
export async function updateUserSetupFlags(
  userId: string,
  flags: Partial<Pick<UserMetadata, 'profileComplete' | 'clubsComplete' | 'onboardingComplete'>>
): Promise<void> {
  if (!db) return;
  try {
    await updateDoc(doc(db, 'users', userId), flags as Record<string, boolean>);
  } catch (error) {
    console.error('[Auth] Failed to update setup flags:', error);
    throw error;
  }
}

/**
 * Mark onboarding finished on the **shared** flag that both web and mobile read.
 *
 * `users/{uid}.onboardingComplete` is the single cross-platform source of truth.
 * Completing and skipping both set it to `true` — a skip is a decision, and
 * re-walling someone who chose to skip is exactly the roadblock we are removing.
 *
 * Also written: `onboardingCompletedAt` (ISO) and `onboardingSkipped` (bool), the
 * same fields the mobile app writes.
 *
 * `profileComplete` is set alongside for backwards compatibility — older code
 * paths and the Loops email triggers still read it (see docs/loops/EMAIL-SETUP.md).
 *
 * Uses `setDoc(..., {merge:true})` rather than `updateDoc` so it succeeds even when
 * the user document is missing (a zombie-recovery case).
 */
export async function markOnboardingCompleteShared(
  userId: string,
  options: { skipped: boolean }
): Promise<void> {
  if (!db) throw new Error('Firestore is not initialized');

  await setDoc(
    doc(db, 'users', userId),
    {
      onboardingComplete: true,
      // serverTimestamp(), matching mobile's OnboardingService.markComplete
      // byte-for-byte (src/services/onboardingService.ts). An ISO string here
      // would give the same field two different types depending on which
      // platform wrote it last.
      onboardingCompletedAt: serverTimestamp(),
      onboardingSkipped: options.skipped,
      // Legacy companion flag — web-only, kept in step so older readers and the
      // Loops triggers (docs/loops/EMAIL-SETUP.md) don't regress. Mobile does not
      // write this.
      profileComplete: true,
    },
    { merge: true }
  );
}

/**
 * Convert Firebase error codes to user-friendly messages
 */
function getAuthErrorMessage(errorCode: string): string {
  const errorMessages: Record<string, string> = {
    'auth/email-already-in-use': 'This email is already registered. Please sign in instead — your account will be set up automatically.',
    'auth/invalid-email': 'Invalid email address. Please check and try again.',
    'auth/operation-not-allowed': 'This sign-in method is not enabled. Please contact support.',
    'auth/weak-password': 'Password is too weak. Please use at least 6 characters.',
    'auth/user-disabled': 'This account has been disabled. Please contact support.',
    'auth/user-not-found': 'No account found with this email. Please sign up first.',
    'auth/wrong-password': 'Incorrect password. Please try again.',
    'auth/invalid-credential': 'Invalid email or password. Please check and try again.',
    'auth/too-many-requests': 'Too many failed attempts. Please try again later.',
    'auth/network-request-failed': 'Network error. Please check your connection and try again.',
    'auth/popup-closed-by-user': 'Sign-in was cancelled. Please try again.',
    'auth/popup-blocked': 'Pop-up was blocked by your browser. Please allow pop-ups and try again.',
    'auth/account-exists-with-different-credential': 'An account already exists with this email using a different sign-in method.',
  };

  return errorMessages[errorCode] || 'An unexpected error occurred. Please try again.';
}
