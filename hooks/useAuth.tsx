/**
 * useAuth Hook
 * Custom React hook for authentication state management
 * Provides user state, loading state, and auth methods
 */

'use client';

import { useState, useEffect, useRef, useContext, createContext, ReactNode } from 'react';
import { User } from 'firebase/auth';
import {
  signUp,
  signIn,
  signInWithGoogle,
  signInWithApple,
  signOut,
  resetPassword,
  onIdTokenChange,
  getUserMetadata,
} from '@/services/authService';
import { UserMetadata } from '@/types/user';

// ─── Thresholds ──────────────────────────────────────────────────────────────

/**
 * Idle window before automatic sign-out, reset by any user activity.
 *
 * Raised from 30 minutes to 24 hours: 30 minutes forced a re-login on virtually
 * every return visit, which is a real conversion cost with no security benefit
 * proportional to a golf dashboard. No compliance requirement for the shorter
 * window was found in the repo (no SOC2/HIPAA/PCI cardholder data is handled here
 * — Stripe holds all payment details and we never see a card number).
 */
const INACTIVITY_TIMEOUT_MS = 24 * 60 * 60 * 1000;

/**
 * Lifetime of the `auth-token` cookie the Edge middleware reads.
 *
 * Firebase ID tokens live 1 hour and the SDK rotates them shortly before expiry,
 * firing `onIdTokenChanged` each time. Keeping the cookie aligned with the token
 * lifetime plus a small skew means it is always rewritten before it lapses.
 */
const AUTH_COOKIE_MAX_AGE_SECONDS = 60 * 60;

/** Activity events that reset the idle timer. */
const ACTIVITY_EVENTS = ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll', 'click'] as const;

interface AuthContextType {
  user: User | null;
  userMetadata: UserMetadata | null;
  loading: boolean;
  error: string | null;
  refreshMetadata: () => Promise<void>;
  signUp: (email: string, password: string, displayName?: string) => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  /** Resolves with `isNewUser` so callers can gate `account_created`. */
  signInWithGoogle: () => Promise<{ isNewUser: boolean }>;
  signInWithApple: () => Promise<{ isNewUser: boolean }>;
  signOut: () => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  clearError: () => void;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

/**
 * Auth Provider Component
 * Wrap your app with this to provide auth context
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [userMetadata, setUserMetadata] = useState<UserMetadata | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const inactivityTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Auto sign-out on inactivity
  useEffect(() => {
    if (!user) return;

    const resetTimer = () => {
      if (inactivityTimer.current) clearTimeout(inactivityTimer.current);
      inactivityTimer.current = setTimeout(async () => {
        await signOut();
      }, INACTIVITY_TIMEOUT_MS);
    };

    ACTIVITY_EVENTS.forEach(e => window.addEventListener(e, resetTimer, { passive: true }));
    resetTimer();

    return () => {
      if (inactivityTimer.current) clearTimeout(inactivityTimer.current);
      ACTIVITY_EVENTS.forEach(e => window.removeEventListener(e, resetTimer));
    };
  }, [user]); // eslint-disable-line react-hooks/exhaustive-deps

  // Subscribe to ID token changes.
  //
  // This uses onIdTokenChanged rather than onAuthStateChanged deliberately. Both
  // fire on sign-in and sign-out, but only onIdTokenChanged also fires when the
  // SDK rotates the ID token (roughly hourly). The cookie below is what the Edge
  // middleware inspects, so refreshing it on rotation is what stops it lapsing
  // mid-session and bouncing a signed-in user to /login.
  useEffect(() => {
    const unsubscribe = onIdTokenChange(async (firebaseUser) => {
      setUser(firebaseUser);

      // Sync a client-side cookie so the middleware can detect auth state.
      // Firebase stores tokens in IndexedDB (not cookies), so without this
      // the middleware would redirect authenticated users back to /login.
      if (firebaseUser) {
        // `Secure` would make the cookie silently fail over plain http, so it is
        // only set when the page is actually served securely (production and
        // localhost-over-https). Without this, local dev over http never gets a
        // cookie and every app route redirects to /login.
        const secure = typeof window !== 'undefined' && window.location.protocol === 'https:' ? ' Secure;' : '';
        document.cookie = `auth-token=1; path=/; SameSite=Strict;${secure} max-age=${AUTH_COOKIE_MAX_AGE_SECONDS}`;
        const metadata = await getUserMetadata(firebaseUser.uid);
        setUserMetadata(metadata);
      } else {
        document.cookie = 'auth-token=; path=/; SameSite=Strict; max-age=0';
        setUserMetadata(null);
      }

      setLoading(false);
    });

    return () => unsubscribe();
  }, []);

  // Sign up method
  const handleSignUp = async (
    email: string,
    password: string,
    displayName?: string
  ) => {
    try {
      setError(null);
      setLoading(true);
      await signUp(email, password, displayName);
      // User state will be updated by onAuthStateChange
    } catch (err: any) {
      setError(err.message);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  // Sign in method
  const handleSignIn = async (email: string, password: string) => {
    try {
      setError(null);
      setLoading(true);
      await signIn(email, password);
      // User state will be updated by onAuthStateChange
    } catch (err: any) {
      setError(err.message);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  // Google sign in method
  const handleSignInWithGoogle = async () => {
    try {
      setError(null);
      setLoading(true);
      const { isNewUser } = await signInWithGoogle();
      // User state will be updated by onIdTokenChange
      return { isNewUser };
    } catch (err: any) {
      setError(err.message);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  // Apple sign in method
  const handleSignInWithApple = async () => {
    try {
      setError(null);
      setLoading(true);
      const { isNewUser } = await signInWithApple();
      // User state will be updated by onIdTokenChange
      return { isNewUser };
    } catch (err: any) {
      setError(err.message);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  // Sign out method
  const handleSignOut = async () => {
    try {
      setError(null);
      setLoading(true);
      await signOut();
      // User state will be updated by onAuthStateChange
    } catch (err: any) {
      setError(err.message);
      throw err;
    } finally {
      setLoading(false);
    }
  };

  // Password reset method
  const handleResetPassword = async (email: string) => {
    try {
      setError(null);
      await resetPassword(email);
    } catch (err: any) {
      setError(err.message);
      throw err;
    }
  };

  // Clear error method
  const clearError = () => {
    setError(null);
  };

  const refreshMetadata = async () => {
    if (!user) return;
    const metadata = await getUserMetadata(user.uid);
    setUserMetadata(metadata);
  };

  const value: AuthContextType = {
    user,
    userMetadata,
    loading,
    error,
    refreshMetadata,
    signUp: handleSignUp,
    signIn: handleSignIn,
    signInWithGoogle: handleSignInWithGoogle,
    signInWithApple: handleSignInWithApple,
    signOut: handleSignOut,
    resetPassword: handleResetPassword,
    clearError,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/**
 * useAuth Hook
 * Use this hook in any component to access auth state and methods
 *
 * @example
 * const { user, signIn, signOut } = useAuth();
 */
export function useAuth(): AuthContextType {
  const context = useContext(AuthContext);

  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }

  return context;
}

/**
 * Hook to check if user has completed onboarding
 */
export function useRequireOnboarding(): boolean {
  const { userMetadata } = useAuth();
  return userMetadata?.onboardingComplete || false;
}

/**
 * Hook to check if user has completed profile setup
 */
export function useRequireProfile(): boolean {
  const { userMetadata } = useAuth();
  return userMetadata?.profileComplete || false;
}

/**
 * Hook to check if user has completed club setup
 */
export function useRequireClubs(): boolean {
  const { userMetadata } = useAuth();
  return userMetadata?.clubsComplete || false;
}
