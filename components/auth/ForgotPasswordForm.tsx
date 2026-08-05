/**
 * Forgot-password form — shared by the localized and non-localized routes.
 *
 * The app has two parallel route trees (`app/*` and `app/[locale]/*`). next-intl's
 * `useTranslations` only works inside `[locale]`, so copy is injected as a prop and
 * this component stays translation-agnostic.
 *
 * Everything security-relevant lives here so it cannot drift between the two
 * routes: the account-existence privacy behaviour and the error mapping.
 *
 * ## Account-existence privacy
 *
 * The confirmation shown is identical whether or not an account exists, including
 * when Firebase reports `auth/user-not-found` — that error is deliberately
 * swallowed and treated as success. Surfacing it would make this form an oracle for
 * discovering which addresses have accounts.
 *
 * Rate-limit and network errors ARE surfaced: they are actionable by the user and
 * reveal nothing about whether an account exists.
 */

'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { CardHeader, CardContent, CardFooter } from '@/components/ui/Card';
import { trackPasswordResetRequested } from '@/lib/analytics/funnelEvents';

/** Pre-flight format check so an obvious typo never costs a round trip. */
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export interface ForgotPasswordCopy {
  title: string;
  description: string;
  emailLabel: string;
  emailPlaceholder: string;
  submit: string;
  submitting: string;
  backToLogin: string;
  successTitle: string;
  successBody: string;
  successHint: string;
  resend: string;
  errorInvalidEmail: string;
  errorRateLimited: string;
  errorNetwork: string;
  errorGeneric: string;
}

interface Props {
  copy: ForgotPasswordCopy;
  /** Injected from useAuth so this component is trivially testable. */
  resetPassword: (email: string) => Promise<void>;
  /** Href of the sign-in page — differs between route trees. */
  loginHref?: string;
}

/**
 * Classify a reset failure.
 *
 * Exported for tests: the `user-not-found` → `treat-as-success` mapping is the
 * privacy guarantee and deserves direct coverage.
 */
export type ResetOutcome = 'success' | 'rate-limited' | 'network' | 'invalid-email' | 'generic';

export function classifyResetError(err: unknown): ResetOutcome {
  const code = (err as { code?: string })?.code ?? '';
  const message = (err as { message?: string })?.message ?? '';
  const haystack = `${code} ${message}`;

  // Treated as success on purpose — never reveal whether the account exists.
  if (/user-not-found|No account found/i.test(haystack)) return 'success';
  if (/too-many-requests|Too many/i.test(haystack)) return 'rate-limited';
  if (/network-request-failed|Network error|Failed to fetch/i.test(haystack)) return 'network';
  if (/invalid-email|Invalid email address/i.test(haystack)) return 'invalid-email';
  return 'generic';
}

export function ForgotPasswordForm({ copy, resetPassword, loginHref = '/login' }: Props) {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;

    const trimmed = email.trim();
    if (!EMAIL_PATTERN.test(trimmed)) {
      setInlineError(copy.errorInvalidEmail);
      return;
    }

    setSubmitting(true);
    setInlineError(null);

    try {
      await resetPassword(trimmed);
      trackPasswordResetRequested();
      setSent(true);
    } catch (err) {
      const outcome = classifyResetError(err);

      if (outcome === 'success') {
        trackPasswordResetRequested();
        setSent(true);
      } else if (outcome === 'rate-limited') {
        setInlineError(copy.errorRateLimited);
      } else if (outcome === 'network') {
        setInlineError(copy.errorNetwork);
      } else if (outcome === 'invalid-email') {
        setInlineError(copy.errorInvalidEmail);
      } else {
        console.error('[ForgotPassword] Reset failed:', err);
        setInlineError(copy.errorGeneric);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      {sent ? (
        <>
          <CardHeader title={copy.successTitle} description={copy.successBody} />
          <CardContent>
            <div
              className="bg-green-50 border border-green-200 text-green-800 px-4 py-3 rounded-lg mb-6 text-sm"
              role="status"
              aria-live="polite"
            >
              {copy.successHint}
            </div>

            <Button
              type="button"
              variant="outline"
              fullWidth
              onClick={() => {
                setSent(false);
                setInlineError(null);
              }}
            >
              {copy.resend}
            </Button>
          </CardContent>
        </>
      ) : (
        <>
          <h1 className="sr-only">{copy.title}</h1>
          <CardHeader title={copy.title} description={copy.description} />
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <Input
                label={copy.emailLabel}
                type="email"
                autoComplete="email"
                placeholder={copy.emailPlaceholder}
                value={email}
                error={inlineError ?? undefined}
                fullWidth
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (inlineError) setInlineError(null);
                }}
              />

              <Button
                type="submit"
                fullWidth
                loading={submitting}
                disabled={submitting}
                className="!bg-[#B87333] !text-white !border-2 !border-[#B87333] hover:!bg-[#8B4513] hover:!border-[#8B4513]"
              >
                {submitting ? copy.submitting : copy.submit}
              </Button>
            </form>
          </CardContent>
        </>
      )}

      <CardFooter className="justify-center">
        <Link href={loginHref} className="text-primary hover:text-primary-600 font-medium text-sm transition-colors">
          {copy.backToLogin}
        </Link>
      </CardFooter>
    </>
  );
}
