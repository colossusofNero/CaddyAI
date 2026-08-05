/**
 * Forgot-password form tests.
 *
 * The load-bearing case is account-existence privacy: a nonexistent address must
 * produce byte-identical output to an existing one.
 */

import React from 'react';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ForgotPasswordForm, classifyResetError, type ForgotPasswordCopy } from '../auth/ForgotPasswordForm';

jest.mock('@/lib/analytics/funnelEvents', () => ({
  trackPasswordResetRequested: jest.fn(),
}));

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { trackPasswordResetRequested } = require('@/lib/analytics/funnelEvents');

const COPY: ForgotPasswordCopy = {
  title: 'Reset your password',
  description: 'Enter the email you signed up with.',
  emailLabel: 'Email',
  emailPlaceholder: 'you@example.com',
  submit: 'Send reset link',
  submitting: 'Sending…',
  backToLogin: 'Back to sign in',
  successTitle: 'Check your email',
  successBody: 'If an account exists for this address, a reset link has been sent.',
  successHint: 'It can take a minute to arrive.',
  resend: 'Send another link',
  errorInvalidEmail: 'Please enter a valid email address.',
  errorRateLimited: 'Too many attempts. Please wait a few minutes and try again.',
  errorNetwork: 'Network error. Please check your connection and try again.',
  errorGeneric: 'Something went wrong. Please try again.',
};

function setup(resetPassword: (email: string) => Promise<void>) {
  return {
    user: userEvent.setup(),
    ...render(<ForgotPasswordForm copy={COPY} resetPassword={resetPassword} />),
  };
}

const firebaseError = (code: string, message = '') => Object.assign(new Error(message), { code });

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  jest.restoreAllMocks();
});

// ─── classifyResetError ──────────────────────────────────────────────────────

describe('classifyResetError', () => {
  it('maps user-not-found to SUCCESS so account existence never leaks', () => {
    expect(classifyResetError(firebaseError('auth/user-not-found'))).toBe('success');
    expect(classifyResetError(new Error('No account found with this email.'))).toBe('success');
  });

  it('maps rate limiting', () => {
    expect(classifyResetError(firebaseError('auth/too-many-requests'))).toBe('rate-limited');
    expect(classifyResetError(new Error('Too many failed attempts.'))).toBe('rate-limited');
  });

  it('maps network failure', () => {
    expect(classifyResetError(firebaseError('auth/network-request-failed'))).toBe('network');
    expect(classifyResetError(new TypeError('Failed to fetch'))).toBe('network');
  });

  it('maps invalid email', () => {
    expect(classifyResetError(firebaseError('auth/invalid-email'))).toBe('invalid-email');
  });

  it('falls back to generic for anything unrecognized', () => {
    expect(classifyResetError(firebaseError('auth/internal-error'))).toBe('generic');
    expect(classifyResetError(null)).toBe('generic');
    expect(classifyResetError(undefined)).toBe('generic');
    expect(classifyResetError('a string')).toBe('generic');
  });
});

// ─── Happy path ──────────────────────────────────────────────────────────────

describe('submitting a valid address', () => {
  it('calls resetPassword with the trimmed email and shows the confirmation', async () => {
    const resetPassword = jest.fn().mockResolvedValue(undefined);
    const { user } = setup(resetPassword);

    await user.type(screen.getByLabelText(/email/i), '  golfer@example.com  ');
    await user.click(screen.getByRole('button', { name: COPY.submit }));

    await waitFor(() => {
      expect(resetPassword).toHaveBeenCalledWith('golfer@example.com');
    });
    expect(await screen.findByText(COPY.successTitle)).toBeInTheDocument();
    expect(screen.getByText(COPY.successBody)).toBeInTheDocument();
  });

  it('emits password_reset_requested exactly once', async () => {
    const { user } = setup(jest.fn().mockResolvedValue(undefined));

    await user.type(screen.getByLabelText(/email/i), 'golfer@example.com');
    await user.click(screen.getByRole('button', { name: COPY.submit }));

    await waitFor(() => expect(trackPasswordResetRequested).toHaveBeenCalledTimes(1));
  });

  it('offers a way back to the form to resend', async () => {
    const { user } = setup(jest.fn().mockResolvedValue(undefined));

    await user.type(screen.getByLabelText(/email/i), 'golfer@example.com');
    await user.click(screen.getByRole('button', { name: COPY.submit }));

    const resend = await screen.findByRole('button', { name: COPY.resend });
    await user.click(resend);

    expect(await screen.findByRole('button', { name: COPY.submit })).toBeInTheDocument();
  });
});

// ─── Privacy ─────────────────────────────────────────────────────────────────

describe('account-existence privacy', () => {
  it('shows the SAME confirmation for a nonexistent account', async () => {
    const resetPassword = jest.fn().mockRejectedValue(firebaseError('auth/user-not-found'));
    const { user } = setup(resetPassword);

    await user.type(screen.getByLabelText(/email/i), 'nobody@example.com');
    await user.click(screen.getByRole('button', { name: COPY.submit }));

    expect(await screen.findByText(COPY.successTitle)).toBeInTheDocument();
    expect(screen.getByText(COPY.successBody)).toBeInTheDocument();
  });

  it('never renders wording that implies the account is missing', async () => {
    const resetPassword = jest.fn().mockRejectedValue(
      firebaseError('auth/user-not-found', 'No account found with this email. Please sign up first.')
    );
    const { user, container } = setup(resetPassword);

    await user.type(screen.getByLabelText(/email/i), 'nobody@example.com');
    await user.click(screen.getByRole('button', { name: COPY.submit }));
    await screen.findByText(COPY.successTitle);

    const text = container.textContent ?? '';
    expect(text).not.toMatch(/no account/i);
    expect(text).not.toMatch(/not found/i);
    expect(text).not.toMatch(/sign up first/i);
    expect(text).not.toMatch(/doesn't exist|does not exist/i);
  });

  it('renders identical markup for existing and nonexistent addresses', async () => {
    const renderFor = async (resetPassword: jest.Mock) => {
      const { user, container, unmount } = setup(resetPassword);
      await user.type(screen.getByLabelText(/email/i), 'someone@example.com');
      await user.click(screen.getByRole('button', { name: COPY.submit }));
      await screen.findByText(COPY.successTitle);
      const html = container.innerHTML;
      unmount();
      return html;
    };

    const existing = await renderFor(jest.fn().mockResolvedValue(undefined));
    const missing = await renderFor(jest.fn().mockRejectedValue(firebaseError('auth/user-not-found')));

    expect(missing).toBe(existing);
  });
});

// ─── Error handling ──────────────────────────────────────────────────────────

describe('error handling', () => {
  it('rejects a malformed address inline without calling the network', async () => {
    const resetPassword = jest.fn();
    const { user } = setup(resetPassword);

    await user.type(screen.getByLabelText(/email/i), 'not-an-email');
    await user.click(screen.getByRole('button', { name: COPY.submit }));

    expect(await screen.findByText(COPY.errorInvalidEmail)).toBeInTheDocument();
    expect(resetPassword).not.toHaveBeenCalled();
  });

  it('surfaces a friendly retry message when rate limited', async () => {
    const { user } = setup(jest.fn().mockRejectedValue(firebaseError('auth/too-many-requests')));

    await user.type(screen.getByLabelText(/email/i), 'golfer@example.com');
    await user.click(screen.getByRole('button', { name: COPY.submit }));

    expect(await screen.findByText(COPY.errorRateLimited)).toBeInTheDocument();
    expect(screen.queryByText(COPY.successTitle)).not.toBeInTheDocument();
  });

  it('surfaces network failure', async () => {
    const { user } = setup(jest.fn().mockRejectedValue(firebaseError('auth/network-request-failed')));

    await user.type(screen.getByLabelText(/email/i), 'golfer@example.com');
    await user.click(screen.getByRole('button', { name: COPY.submit }));

    expect(await screen.findByText(COPY.errorNetwork)).toBeInTheDocument();
  });

  it('surfaces a generic message for unknown failures', async () => {
    const { user } = setup(jest.fn().mockRejectedValue(firebaseError('auth/internal-error')));

    await user.type(screen.getByLabelText(/email/i), 'golfer@example.com');
    await user.click(screen.getByRole('button', { name: COPY.submit }));

    expect(await screen.findByText(COPY.errorGeneric)).toBeInTheDocument();
  });

  it('does not emit the analytics event on a real failure', async () => {
    const { user } = setup(jest.fn().mockRejectedValue(firebaseError('auth/too-many-requests')));

    await user.type(screen.getByLabelText(/email/i), 'golfer@example.com');
    await user.click(screen.getByRole('button', { name: COPY.submit }));
    await screen.findByText(COPY.errorRateLimited);

    expect(trackPasswordResetRequested).not.toHaveBeenCalled();
  });

  it('clears the error once the user edits the field', async () => {
    const { user } = setup(jest.fn());

    await user.type(screen.getByLabelText(/email/i), 'bad');
    await user.click(screen.getByRole('button', { name: COPY.submit }));
    expect(await screen.findByText(COPY.errorInvalidEmail)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/email/i), 'x');
    await waitFor(() => {
      expect(screen.queryByText(COPY.errorInvalidEmail)).not.toBeInTheDocument();
    });
  });
});

// ─── Navigation ──────────────────────────────────────────────────────────────

describe('navigation', () => {
  it('always links back to sign in', () => {
    setup(jest.fn());
    expect(screen.getByRole('link', { name: COPY.backToLogin })).toHaveAttribute('href', '/login');
  });
});
