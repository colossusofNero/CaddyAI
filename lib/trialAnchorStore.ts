/**
 * Firestore + localStorage implementation of the trial-anchor fallback store.
 *
 * Kept apart from `lib/trialStatus.ts` so that module stays pure and its tests
 * need no Firebase mocks.
 *
 * `firstSeenAt` is shared with the mobile app under exactly that field name. The
 * local mirror is keyed per-UID (`trialFirstSeenAt:<uid>`) rather than mobile's
 * single global key, because one browser profile routinely signs into several
 * accounts — see the docblock in `lib/trialStatus.ts`.
 *
 * Reconciliation (earliest-wins, back-fill) lives in `resolveTrialAnchor`; this
 * module only reads and writes what it is told.
 */

'use client';

import { doc, getDoc, setDoc, Timestamp, getFirestore } from 'firebase/firestore';
import { getApps } from 'firebase/app';
import { FIRST_SEEN_FIELD, FIRST_SEEN_STORAGE_PREFIX, type AnchorStore } from './trialStatus';

/** Coerce the several shapes a Firestore timestamp can arrive in to epoch ms. */
function toMillis(value: unknown): number | null {
  if (value == null) return null;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const ms = new Date(value).getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  const candidate = value as { toMillis?: () => number; seconds?: number; _seconds?: number };
  if (typeof candidate.toMillis === 'function') {
    const ms = candidate.toMillis();
    return Number.isFinite(ms) ? ms : null;
  }
  const secs = candidate.seconds ?? candidate._seconds;
  if (typeof secs === 'number') return secs * 1000;
  return null;
}

export function createFirestoreAnchorStore(): AnchorStore {
  const db = () => getFirestore(getApps()[0]);
  const key = (uid: string) => `${FIRST_SEEN_STORAGE_PREFIX}${uid}`;

  return {
    async readRemote(uid: string): Promise<number | null> {
      const snap = await getDoc(doc(db(), 'users', uid));
      if (!snap.exists()) return null;
      return toMillis(snap.data()?.[FIRST_SEEN_FIELD]);
    },

    async writeRemote(uid: string, ms: number): Promise<void> {
      // An explicit Timestamp, not serverTimestamp(): the caller has already
      // decided which instant to persist (the earliest known), and
      // serverTimestamp() would overwrite that with "now" — silently extending
      // the grace window it is meant to pin down.
      await setDoc(
        doc(db(), 'users', uid),
        { [FIRST_SEEN_FIELD]: Timestamp.fromMillis(ms) },
        { merge: true }
      );
    },

    readLocal(uid: string): number | null {
      if (typeof window === 'undefined') return null;
      try {
        return toMillis(window.localStorage.getItem(key(uid)));
      } catch {
        // Private mode / storage disabled — the remote value carries it.
        return null;
      }
    },

    writeLocal(uid: string, ms: number): void {
      if (typeof window === 'undefined') return;
      try {
        window.localStorage.setItem(key(uid), new Date(ms).toISOString());
      } catch {
        /* storage unavailable — non-fatal, remote is the durable copy */
      }
    },
  };
}
