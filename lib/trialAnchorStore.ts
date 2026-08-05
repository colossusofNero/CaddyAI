/**
 * Firestore implementation of the trial-anchor fallback store.
 *
 * Kept apart from `lib/trialStatus.ts` so that module stays pure and its tests
 * need no Firebase mocks.
 *
 * `firstSeenAt` is shared with the mobile app under exactly this field name. It is
 * written with `serverTimestamp()` and **only when absent** — an existing value,
 * whichever platform wrote it, always wins so both compute the same grace window.
 */

'use client';

import { doc, getDoc, setDoc, serverTimestamp, getFirestore } from 'firebase/firestore';
import { getApps } from 'firebase/app';
import { FIRST_SEEN_FIELD, type AnchorStore } from './trialStatus';

/** Coerce the several shapes a Firestore timestamp can arrive in to epoch ms. */
function toMillis(value: unknown): number | null {
  if (value == null) return null;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const ms = new Date(value).getTime();
    return Number.isFinite(ms) ? ms : null;
  }
  const candidate = value as { toMillis?: () => number; seconds?: number };
  if (typeof candidate.toMillis === 'function') {
    const ms = candidate.toMillis();
    return Number.isFinite(ms) ? ms : null;
  }
  if (typeof candidate.seconds === 'number') return candidate.seconds * 1000;
  return null;
}

export function createFirestoreAnchorStore(): AnchorStore {
  const db = () => getFirestore(getApps()[0]);

  return {
    async readFirstSeenAt(uid: string): Promise<number | null> {
      const snap = await getDoc(doc(db(), 'users', uid));
      if (!snap.exists()) return null;
      return toMillis(snap.data()?.[FIRST_SEEN_FIELD]);
    },

    async writeFirstSeenAt(uid: string): Promise<number | null> {
      const ref = doc(db(), 'users', uid);

      // Re-check immediately before writing: mobile may have written it between
      // our read and now. Never clobber an existing anchor.
      const snap = await getDoc(ref);
      const existing = snap.exists() ? toMillis(snap.data()?.[FIRST_SEEN_FIELD]) : null;
      if (existing !== null) return existing;

      await setDoc(ref, { [FIRST_SEEN_FIELD]: serverTimestamp() }, { merge: true });

      // serverTimestamp() resolves server-side, so read it back rather than
      // guessing. Falling back to client time keeps the user inside grace if the
      // read-back fails.
      const after = await getDoc(ref);
      return after.exists() ? toMillis(after.data()?.[FIRST_SEEN_FIELD]) ?? Date.now() : Date.now();
    },
  };
}
