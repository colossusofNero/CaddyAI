/**
 * Trial anchor tests.
 *
 * The five cases named in the brief:
 *   1. normal anchor
 *   2. zombie-recovered account (Firestore createdAt NEWER than Auth
 *      creationTime — must use Auth)
 *   3. unreadable anchor within grace
 *   4. unreadable anchor past grace
 *   5. firstSeenAt pre-existing from mobile is honored, not overwritten
 */

import {
  parseAuthCreationTime,
  earliestMs,
  selectTrialAnchor,
  computeTrialStatus,
  resolveTrialAnchor,
  getTrialStatus,
  __resetTrialSessionFlagsForTests,
  TRIAL_GRACE_DAYS,
  FIRST_SEEN_FIELD,
  FIRST_SEEN_STORAGE_PREFIX,
  type AnchorStore,
} from '../trialStatus';
import { TRIAL_PERIOD_DAYS } from '../trialConfig';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** 2026-08-04T19:13:06Z — the shape Firebase Auth actually returns. */
const AUTH_CREATION = 'Tue, 04 Aug 2026 19:13:06 GMT';
const AUTH_CREATION_MS = new Date(AUTH_CREATION).getTime();

const daysAfterAuth = (d: number) => AUTH_CREATION_MS + d * MS_PER_DAY;

/** In-memory store with inspectable state. */
function makeStore(initial: { remote?: number | null; local?: number | null } = {}) {
  const state = {
    remote: initial.remote ?? null,
    local: initial.local ?? null,
  };
  const store: AnchorStore & { state: typeof state } = {
    state,
    readRemote: jest.fn(async () => state.remote),
    writeRemote: jest.fn(async (_uid: string, ms: number) => {
      state.remote = ms;
    }),
    readLocal: jest.fn(() => state.local),
    writeLocal: jest.fn((_uid: string, ms: number) => {
      state.local = ms;
    }),
  };
  return store;
}

const userWithAuth = { uid: 'u1', metadata: { creationTime: AUTH_CREATION } };
const userNoAuth = { uid: 'u1', metadata: { creationTime: null } };

beforeEach(() => {
  __resetTrialSessionFlagsForTests();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

// ─── Pure helpers ────────────────────────────────────────────────────────────

describe('parseAuthCreationTime', () => {
  it('parses the RFC-1123 string Firebase returns', () => {
    expect(parseAuthCreationTime(AUTH_CREATION)).toBe(AUTH_CREATION_MS);
  });

  it('accepts a numeric epoch', () => {
    expect(parseAuthCreationTime(AUTH_CREATION_MS)).toBe(AUTH_CREATION_MS);
  });

  it('returns null for unparseable input rather than NaN or epoch 0', () => {
    for (const bad of ['', '   ', 'not a date', null, undefined, {}, [], NaN]) {
      expect(parseAuthCreationTime(bad)).toBeNull();
    }
    expect(parseAuthCreationTime('garbage')).not.toBe(0);
  });
});

describe('earliestMs', () => {
  it('returns the smallest finite value', () => {
    expect(earliestMs(300, 100, 200)).toBe(100);
  });

  it('ignores null, undefined and NaN', () => {
    expect(earliestMs(null, 500, undefined, NaN)).toBe(500);
  });

  it('returns null when nothing is usable', () => {
    expect(earliestMs(null, undefined, NaN)).toBeNull();
    expect(earliestMs()).toBeNull();
  });
});

// ─── Case 1: normal anchor ──────────────────────────────────────────────────

describe('case 1 — normal anchor (Auth creationTime present)', () => {
  it('anchors on Auth and grants the full trial window', () => {
    const anchor = selectTrialAnchor({ authCreationTime: AUTH_CREATION });
    expect(anchor).toEqual({ anchorMs: AUTH_CREATION_MS, source: 'auth' });

    const status = computeTrialStatus(anchor, daysAfterAuth(1));
    expect(status.isActive).toBe(true);
    expect(status.isGrace).toBe(false);
    expect(status.windowDays).toBe(TRIAL_PERIOD_DAYS);
    expect(status.daysRemaining).toBe(TRIAL_PERIOD_DAYS - 1);
  });

  it('is active on the final day and expired just past the window', () => {
    const anchor = selectTrialAnchor({ authCreationTime: AUTH_CREATION });
    expect(computeTrialStatus(anchor, daysAfterAuth(TRIAL_PERIOD_DAYS) - 1000).isActive).toBe(true);

    const justPast = computeTrialStatus(anchor, daysAfterAuth(TRIAL_PERIOD_DAYS) + 1000);
    expect(justPast.isActive).toBe(false);
    expect(justPast.daysRemaining).toBe(0);
  });

  it('never touches the fallback store when Auth is readable', async () => {
    const store = makeStore();
    const onAnchorUnreadable = jest.fn();

    const anchor = await resolveTrialAnchor(userWithAuth, store, { onAnchorUnreadable });

    expect(anchor).toEqual({ anchorMs: AUTH_CREATION_MS, source: 'auth' });
    expect(store.readRemote).not.toHaveBeenCalled();
    expect(store.readLocal).not.toHaveBeenCalled();
    expect(store.writeRemote).not.toHaveBeenCalled();
    expect(onAnchorUnreadable).not.toHaveBeenCalled();
  });
});

// ─── Case 2: zombie-recovered account ───────────────────────────────────────

describe('case 2 — zombie-recovered account (Firestore createdAt newer than Auth)', () => {
  const firestoreCreatedAt = daysAfterAuth(10);

  it('uses Auth creationTime and ignores the newer Firestore createdAt', () => {
    const anchor = selectTrialAnchor({ authCreationTime: AUTH_CREATION, firestoreCreatedAt });
    expect(anchor.source).toBe('auth');
    expect(anchor.anchorMs).toBe(AUTH_CREATION_MS);
    expect(anchor.anchorMs).not.toBe(firestoreCreatedAt);
  });

  it('reports expired when Auth says expired even though Firestore looks fresh', () => {
    const now = daysAfterAuth(TRIAL_PERIOD_DAYS + 5);

    const correct = computeTrialStatus(
      selectTrialAnchor({ authCreationTime: AUTH_CREATION, firestoreCreatedAt }),
      now
    );
    expect(correct.isActive).toBe(false);

    // Demonstrate the bug this guards against.
    const wrong = computeTrialStatus({ anchorMs: firestoreCreatedAt, source: 'auth' }, now);
    expect(wrong.isActive).toBe(true);
    expect(wrong.isActive).not.toBe(correct.isActive);
  });

  it('agrees with mobile, which anchors on the same Auth value', () => {
    const web = computeTrialStatus(
      selectTrialAnchor({ authCreationTime: AUTH_CREATION, firestoreCreatedAt }),
      daysAfterAuth(20)
    );
    const mobile = computeTrialStatus({ anchorMs: AUTH_CREATION_MS, source: 'auth' }, daysAfterAuth(20));
    expect(web.daysRemaining).toBe(mobile.daysRemaining);
  });
});

// ─── Case 3: unreadable anchor, within grace ────────────────────────────────

describe('case 3 — unreadable Auth anchor, within grace', () => {
  it('falls back to firstSeenAt with the shortened grace window', () => {
    const anchor = selectTrialAnchor({ authCreationTime: null, firstSeenAtMs: AUTH_CREATION_MS });
    expect(anchor.source).toBe('firstSeenAt');

    const status = computeTrialStatus(anchor, daysAfterAuth(TRIAL_GRACE_DAYS - 1));
    expect(status.isActive).toBe(true);
    expect(status.isGrace).toBe(true);
    expect(status.windowDays).toBe(TRIAL_GRACE_DAYS);
  });

  it('grace is shorter than a full trial — not a second trial', () => {
    expect(TRIAL_GRACE_DAYS).toBeLessThan(TRIAL_PERIOD_DAYS);
  });

  it('records firstSeenAt on both sides when neither has one', async () => {
    const store = makeStore();
    const now = daysAfterAuth(0);

    const anchor = await resolveTrialAnchor(userNoAuth, store, { nowMs: now });

    expect(anchor).toEqual({ anchorMs: now, source: 'firstSeenAt' });
    expect(store.writeRemote).toHaveBeenCalledWith('u1', now);
    expect(store.writeLocal).toHaveBeenCalledWith('u1', now);
  });

  it('emits trial_anchor_unreadable once per session, not per call', async () => {
    const store = makeStore({ remote: AUTH_CREATION_MS });
    const onAnchorUnreadable = jest.fn();

    await resolveTrialAnchor(userNoAuth, store, { onAnchorUnreadable });
    await resolveTrialAnchor(userNoAuth, store, { onAnchorUnreadable });
    await resolveTrialAnchor(userNoAuth, store, { onAnchorUnreadable });

    expect(onAnchorUnreadable).toHaveBeenCalledTimes(1);
  });

  it('still resolves when the analytics callback throws', async () => {
    const store = makeStore({ remote: AUTH_CREATION_MS });
    const anchor = await resolveTrialAnchor(userNoAuth, store, {
      onAnchorUnreadable: () => {
        throw new Error('GA blew up');
      },
    });
    expect(anchor.source).toBe('firstSeenAt');
  });

  it('exposes the shared field name and the per-UID storage prefix', () => {
    expect(FIRST_SEEN_FIELD).toBe('firstSeenAt');
    expect(FIRST_SEEN_STORAGE_PREFIX).toBe('trialFirstSeenAt:');
  });
});

// ─── Case 4: unreadable anchor, past grace ─────────────────────────────────

describe('case 4 — unreadable Auth anchor, past grace', () => {
  it('gates as expired once the grace window closes', () => {
    const anchor = selectTrialAnchor({ authCreationTime: undefined, firstSeenAtMs: AUTH_CREATION_MS });
    const status = computeTrialStatus(anchor, daysAfterAuth(TRIAL_GRACE_DAYS + 1));

    expect(status.isActive).toBe(false);
    expect(status.daysRemaining).toBe(0);
    expect(status.isGrace).toBe(true);
  });

  it('expires against a firstSeenAt already past grace', async () => {
    const store = makeStore({ remote: AUTH_CREATION_MS });
    const status = await getTrialStatus(userNoAuth, store, {
      nowMs: daysAfterAuth(TRIAL_GRACE_DAYS + 2),
    });

    expect(status.isActive).toBe(false);
    expect(status.source).toBe('firstSeenAt');
  });

  it('never grants unlimited access — no anchor means no access', () => {
    const status = computeTrialStatus({ anchorMs: null, source: 'none' }, daysAfterAuth(1));
    expect(status.isActive).toBe(false);
    expect(status.expiresAtMs).toBeNull();
    expect(status.windowDays).toBe(0);
  });

  it('returns no access for a missing user and never touches the store', async () => {
    const store = makeStore();
    expect(await resolveTrialAnchor(null, store)).toEqual({ anchorMs: null, source: 'none' });
    expect(await resolveTrialAnchor(undefined, store)).toEqual({ anchorMs: null, source: 'none' });
    expect(store.readRemote).not.toHaveBeenCalled();
  });

  it('bounds grace from now when neither side can be persisted', async () => {
    const store = makeStore();
    store.readRemote = jest.fn(async () => {
      throw new Error('offline');
    });
    store.writeRemote = jest.fn(async () => {
      throw new Error('offline');
    });
    store.readLocal = jest.fn(() => {
      throw new Error('storage disabled');
    });
    store.writeLocal = jest.fn(() => {
      throw new Error('storage disabled');
    });

    const now = daysAfterAuth(0);
    const status = await getTrialStatus(userNoAuth, store, { nowMs: now });

    // Fails open from now, matching mobile's `start = firstSeen ?? now`, but the
    // window is still bounded by TRIAL_GRACE_DAYS.
    expect(status.isActive).toBe(true);
    expect(status.windowDays).toBe(TRIAL_GRACE_DAYS);
    expect(status.expiresAtMs).toBe(now + TRIAL_GRACE_DAYS * MS_PER_DAY);
  });
});

// ─── Case 5: mobile's firstSeenAt is honored, never overwritten ─────────────

describe("case 5 — mobile's pre-existing firstSeenAt is honored", () => {
  it('adopts the remote value written by mobile without overwriting it', async () => {
    const mobileWrote = AUTH_CREATION_MS;
    const store = makeStore({ remote: mobileWrote, local: null });

    const anchor = await resolveTrialAnchor(userNoAuth, store, { nowMs: daysAfterAuth(3) });

    expect(anchor).toEqual({ anchorMs: mobileWrote, source: 'firstSeenAt' });
    // Remote already held the earliest value — it must not be rewritten.
    expect(store.writeRemote).not.toHaveBeenCalled();
    // The local mirror is back-filled so later visits are cheap.
    expect(store.writeLocal).toHaveBeenCalledWith('u1', mobileWrote);
    expect(store.state.remote).toBe(mobileWrote);
  });

  it('prefers the EARLIER of local and remote', async () => {
    const earlier = AUTH_CREATION_MS;
    const later = daysAfterAuth(5);

    // remote earlier than local
    const a = makeStore({ remote: earlier, local: later });
    expect((await resolveTrialAnchor(userNoAuth, a, { nowMs: daysAfterAuth(6) })).anchorMs).toBe(earlier);

    // local earlier than remote
    __resetTrialSessionFlagsForTests();
    const b = makeStore({ remote: later, local: earlier });
    expect((await resolveTrialAnchor(userNoAuth, b, { nowMs: daysAfterAuth(6) })).anchorMs).toBe(earlier);
  });

  it('writes the earlier value back to whichever side was later', async () => {
    const earlier = AUTH_CREATION_MS;
    const later = daysAfterAuth(5);
    const store = makeStore({ remote: later, local: earlier });

    await resolveTrialAnchor(userNoAuth, store, { nowMs: daysAfterAuth(6) });

    expect(store.writeRemote).toHaveBeenCalledWith('u1', earlier);
    expect(store.state.remote).toBe(earlier);
  });

  it('cannot be restarted by clearing local storage', async () => {
    const originalAnchor = AUTH_CREATION_MS;
    // Firestore retains the anchor even though the local mirror is gone.
    const store = makeStore({ remote: originalAnchor, local: null });

    const status = await getTrialStatus(userNoAuth, store, {
      nowMs: daysAfterAuth(TRIAL_GRACE_DAYS + 1),
    });

    // Still expired — a cleared browser does not buy another grace window.
    expect(status.isActive).toBe(false);
  });

  it('only ever adopts an anchor no later than mobile would use', async () => {
    // Web takes the earliest; mobile is local-first. Web's window can therefore
    // only be shorter or equal — never longer. This is the safety property.
    const remote = AUTH_CREATION_MS;
    const local = daysAfterAuth(4);
    const store = makeStore({ remote, local });

    const web = await resolveTrialAnchor(userNoAuth, store, { nowMs: daysAfterAuth(5) });
    const mobileWouldUse = local; // local-first

    expect(web.anchorMs).toBeLessThanOrEqual(mobileWouldUse);
  });
});
