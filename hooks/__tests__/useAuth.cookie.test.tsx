/**
 * Cookie/listener tests for AuthProvider.
 *
 * The bug being guarded: the `auth-token` cookie the Edge middleware reads has a
 * 1-hour max-age but was only written inside `onAuthStateChanged`, which does NOT
 * fire when the SDK rotates the ID token. The cookie could therefore lapse
 * mid-session, middleware would see no cookie, and a signed-in user got bounced
 * to /login.
 *
 * These tests assert the provider subscribes via `onIdTokenChange` and rewrites the
 * cookie every time that listener fires — including on rotation, where the user
 * object is unchanged.
 */

import React from 'react';
import { render, waitFor, act } from '@testing-library/react';
import type { User } from 'firebase/auth';

const listeners: Array<(user: User | null) => void> = [];
const unsubscribe = jest.fn();

jest.mock('@/services/authService', () => ({
  onIdTokenChange: jest.fn((cb: (user: User | null) => void) => {
    listeners.push(cb);
    return unsubscribe;
  }),
  onAuthStateChange: jest.fn(() => unsubscribe),
  getUserMetadata: jest.fn().mockResolvedValue(null),
  signUp: jest.fn(),
  signIn: jest.fn(),
  signInWithGoogle: jest.fn(),
  signInWithApple: jest.fn(),
  signOut: jest.fn(),
  resetPassword: jest.fn(),
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const authService = require('@/services/authService');
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { AuthProvider } = require('../useAuth');

const fakeUser = { uid: 'u1', email: 'golfer@example.com' } as unknown as User;

/** Read the auth-token cookie value, or null when absent/cleared. */
function authCookie(): string | null {
  const match = document.cookie.match(/(?:^|;\s*)auth-token=([^;]*)/);
  if (!match) return null;
  return match[1] === '' ? null : match[1];
}

function clearCookies() {
  for (const c of document.cookie.split(';')) {
    const name = c.split('=')[0]?.trim();
    if (name) document.cookie = `${name}=; path=/; max-age=0`;
  }
}

beforeEach(() => {
  listeners.length = 0;
  jest.clearAllMocks();
  clearCookies();
});

describe('AuthProvider cookie syncing', () => {
  it('subscribes via onIdTokenChange, not onAuthStateChange', () => {
    render(
      <AuthProvider>
        <div>child</div>
      </AuthProvider>
    );

    expect(authService.onIdTokenChange).toHaveBeenCalledTimes(1);
    expect(authService.onAuthStateChange).not.toHaveBeenCalled();
  });

  it('writes the cookie when a user signs in', async () => {
    render(
      <AuthProvider>
        <div>child</div>
      </AuthProvider>
    );

    expect(authCookie()).toBeNull();

    await act(async () => { await listeners[0](fakeUser); });

    await waitFor(() => expect(authCookie()).toBe('1'));
  });

  it('rewrites the cookie when the SDK rotates the token', async () => {
    render(
      <AuthProvider>
        <div>child</div>
      </AuthProvider>
    );

    await act(async () => { await listeners[0](fakeUser); });
    await waitFor(() => expect(authCookie()).toBe('1'));

    // Simulate the cookie having lapsed (max-age elapsed) while the session is
    // still valid — the exact state that produced the redirect flicker.
    clearCookies();
    expect(authCookie()).toBeNull();

    // Token rotation: onIdTokenChanged fires again with the same user.
    await act(async () => { await listeners[0](fakeUser); });

    await waitFor(() => expect(authCookie()).toBe('1'));
  });

  it('clears the cookie on sign-out', async () => {
    render(
      <AuthProvider>
        <div>child</div>
      </AuthProvider>
    );

    await act(async () => { await listeners[0](fakeUser); });
    await waitFor(() => expect(authCookie()).toBe('1'));

    await act(async () => { await listeners[0](null); });

    await waitFor(() => expect(authCookie()).toBeNull());
  });

  it('unsubscribes on unmount', () => {
    const { unmount } = render(
      <AuthProvider>
        <div>child</div>
      </AuthProvider>
    );
    unmount();
    expect(unsubscribe).toHaveBeenCalled();
  });
});
