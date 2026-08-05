/**
 * User and Authentication Types
 */

import { User as FirebaseUser } from 'firebase/auth';

export interface User extends FirebaseUser {
  // Firebase Auth provides: uid, email, displayName, photoURL, etc.
}

export interface UserMetadata {
  userId: string;
  email: string | null;
  displayName: string | null;
  photoURL: string | null;
  /**
   * Firestore write time. NOT a reliable account-age signal — zombie-state
   * recovery can stamp this days after the account was created. Use Firebase Auth
   * `metadata.creationTime` for anything age- or trial-related (lib/trialStatus.ts).
   */
  createdAt: string;
  lastLoginAt: string;
  /** Shared cross-platform flag. True when onboarding was completed OR skipped. */
  onboardingComplete: boolean;
  /** ISO timestamp set alongside `onboardingComplete`. */
  onboardingCompletedAt?: string | null;
  /** True when the user reached the end of onboarding by skipping it. */
  onboardingSkipped?: boolean;
  profileComplete: boolean;
  clubsComplete: boolean;
}

export interface AuthState {
  user: User | null;
  loading: boolean;
  error: string | null;
}
