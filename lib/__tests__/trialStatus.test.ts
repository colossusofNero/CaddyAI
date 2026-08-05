/**
 * Trial anchor tests.
 *
 * The four cases named in the brief:
 *   1. normal anchor
 *   2. zombie-recovered account (Firestore createdAt NEWER than Auth
 *      creationTime — must use Auth)
 *   3. unreadable anchor within grace
 *   4. unreadable anchor past grace
 */

import {
  parseAuthCreationTime,
  selectTrialAnchor,
  computeTrialStatus,
  resolveTrialAnchor,
  getTrialStatus,
  TRIAL_GRACE_DAYS,
  FIRST_SEEN_FIELD,
  type AnchorStore,
} from '../trialStatus';
import { TRIAL_PERIOD_DAYS } from '../trialConfig';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** 2026-08-04T19:13:06Z — the shape Firebase Auth actually returns. */
const AUTH_CREATION = 'Tue, 04 Aug 2026 19:13:06 GMT';
const AUTH_CREATION_MS = new Date(AUTH_CREATION).getTime();

const daysAfterAuth = (d: number) => AUTH_CREATION_MS + d * MS_PER_DAY;

function makeStore(overrides: Partial<AnchorStore> = {}): AnchorStore {
  return {
    readFirstSeenAt: jest.fn().mockResolvedValue(null),
    writeFirstSeenAt: jest.fn().mockResolvedValue(null),
    ...overrides,
  };
}

beforeEach(() => {
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

// ─── parseAuthCreationTime ───────────────────────────────────────────────────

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
  });

  it('never coerces a bad value into epoch 0 (which would read as long expired)', () => {
    expect(parseAuthCreationTime('garbage')).not.toBe(0);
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

    const lastMoment = computeTrialStatus(anchor, daysAfterAuth(TRIAL_PERIOD_DAYS) - 1000);
    expect(lastMoment.isActive).toBe(true);

    const justPast = computeTrialStatus(anchor, daysAfterAuth(TRIAL_PERIOD_DAYS) + 1000);
    expect(justPast.isActive).toBe(false);
    expect(justPast.daysRemaining).toBe(0);
  });

  it('reports the correct expiry instant', () => {
    const status = computeTrialStatus(
      selectTrialAnchor({ authCreationTime: AUTH_CREATION }),
      daysAfterAuth(1)
    );
    expect(status.expiresAtMs).toBe(AUTH_CREATION_MS + TRIAL_PERIOD_DAYS * MS_PER_DAY);
  });
});

// ─── Case 2: zombie-recovered account ───────────────────────────────────────

describe('case 2 — zombie-recovered account (Firestore createdAt newer than Auth)', () => {
  /**
   * The account was created on Aug 4 but the users/{uid} document was only
   * repaired on Aug 14. Anchoring on Firestore would restart the clock.
   */
  const firestoreCreatedAt = daysAfterAuth(10);

  it('uses Auth creationTime and ignores the newer Firestore createdAt', () => {
    const anchor = selectTrialAnchor({
      authCreationTime: AUTH_CREATION,
      firestoreCreatedAt,
    });

    expect(anchor.source).toBe('auth');
    expect(anchor.anchorMs).toBe(AUTH_CREATION_MS);
    expect(anchor.anchorMs).not.toBe(firestoreCreatedAt);
  });

  it('reports expired when Auth says expired even though Firestore looks fresh', () => {
    // 35 days after the real signup: past a 30-day trial. Anchoring on the
    // Firestore timestamp (10 days old) would wrongly report 5 days remaining.
    const now = daysAfterAuth(TRIAL_PERIOD_DAYS + 5);

    const correct = computeTrialStatus(
      selectTrialAnchor({ authCreationTime: AUTH_CREATION, firestoreCreatedAt }),
      now
    );
    expect(correct.isActive).toBe(false);
    expect(correct.daysRemaining).toBe(0);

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
    const mobile = computeTrialStatus(
      { anchorMs: AUTH_CREATION_MS, source: 'auth' },
      daysAfterAuth(20)
    );
    expect(web.daysRemaining).toBe(mobile.daysRemaining);
    expect(web.isActive).toBe(mobile.isActive);
  });
});

// ─── Case 3: unreadable anchor, within grace ────────────────────────────────

describe('case 3 — unreadable Auth anchor, within grace', () => {
  it('falls back to firstSeenAt with the shortened grace window', () => {
    const firstSeenAtMs = AUTH_CREATION_MS;
    const anchor = selectTrialAnchor({ authCreationTime: null, firstSeenAtMs });

    expect(anchor.source).toBe('firstSeenAt');

    const status = computeTrialStatus(anchor, daysAfterAuth(TRIAL_GRACE_DAYS - 1));
    expect(status.isActive).toBe(true);
    expect(status.isGrace).toBe(true);
    expect(status.windowDays).toBe(TRIAL_GRACE_DAYS);
  });

  it('grace is shorter than a full trial — not a second trial', () => {
    expect(TRIAL_GRACE_DAYS).toBeLessThan(TRIAL_PERIOD_DAYS);
  });

  it('reuses an existing firstSeenAt (possibly written by mobile) without overwriting', async () => {
    const existing = AUTH_CREATION_MS;
    const store = makeStore({ readFirstSeenAt: jest.fn().mockResolvedValue(existing) });

    const anchor = await resolveTrialAnchor(
      { uid: 'u1', metadata: { creationTime: null } },
      store
    );

    expect(anchor).toEqual({ anchorMs: existing, source: 'firstSeenAt' });
    expect(store.readFirstSeenAt).toHaveBeenCalledWith('u1');
    expect(store.writeFirstSeenAt).not.toHaveBeenCalled();
  });

  it('writes firstSeenAt once when absent', async () => {
    const written = AUTH_CREATION_MS;
    const store = makeStore({
      readFirstSeenAt: jest.fn().mockResolvedValue(null),
      writeFirstSeenAt: jest.fn().mockResolvedValue(written),
    });

    const anchor = await resolveTrialAnchor(
      { uid: 'u2', metadata: { creationTime: 'nonsense' } },
      store
    );

    expect(anchor).toEqual({ anchorMs: written, source: 'firstSeenAt' });
    expect(store.writeFirstSeenAt).toHaveBeenCalledTimes(1);
  });

  it('exposes the shared field name for mobile parity', () => {
    expect(FIRST_SEEN_FIELD).toBe('firstSeenAt');
  });
});

// ─── Case 4: unreadable anchor, past grace ──────────────────────────────────

describe('case 4 — unreadable Auth anchor, past grace', () => {
  it('gates as expired once the grace window closes', () => {
    const anchor = selectTrialAnchor({
      authCreationTime: undefined,
      firstSeenAtMs: AUTH_CREATION_MS,
    });

    const status = computeTrialStatus(anchor, daysAfterAuth(TRIAL_GRACE_DAYS + 1));
    expect(status.isActive).toBe(false);
    expect(status.daysRemaining).toBe(0);
    expect(status.isGrace).toBe(true);
  });

  it('never grants unlimited access when no anchor is obtainable', async () => {
    const store = makeStore();
    const status = await getTrialStatus(
      { uid: 'u3', metadata: { creationTime: null } },
      store,
      daysAfterAuth(1)
    );

    expect(status.isActive).toBe(false);
    expect(status.source).toBe('none');
    expect(status.expiresAtMs).toBeNull();
    expect(status.windowDays).toBe(0);
  });

  it('gates as expired when the Firestore fallback read throws', async () => {
    const store = makeStore({
      readFirstSeenAt: jest.fn().mockRejectedValue(new Error('permission-denied')),
    });

    const status = await getTrialStatus(
      { uid: 'u4', metadata: { creationTime: null } },
      store,
      daysAfterAuth(1)
    );

    expect(status.isActive).toBe(false);
    expect(status.source).toBe('none');
  });

  it('returns no access for a missing user', async () => {
    const store = makeStore();
    expect(await resolveTrialAnchor(null, store)).toEqual({ anchorMs: null, source: 'none' });
    expect(await resolveTrialAnchor(undefined, store)).toEqual({ anchorMs: null, source: 'none' });
    expect(store.readFirstSeenAt).not.toHaveBeenCalled();
  });
});
