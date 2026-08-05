/**
 * Forgot Password Page.
 *
 * Thin wrapper: all behaviour lives in `components/auth/ForgotPasswordForm.tsx` so
 * the privacy and error-mapping rules cannot drift from the localized route.
 *
 * This route tree sits outside `[locale]`, where next-intl's `useTranslations` is
 * unavailable, so the copy is inlined in English. It is kept verbatim in sync with
 * `marketing.forgotPassword` in `messages/en.json` — update both together.
 */

'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useAuth } from '@/hooks/useAuth';
import { Card } from '@/components/ui/Card';
import { ForgotPasswordForm, type ForgotPasswordCopy } from '@/components/auth/ForgotPasswordForm';

/** Mirrors `marketing.forgotPassword` in messages/en.json. */
const COPY: ForgotPasswordCopy = {
  title: 'Reset your password',
  description: "Enter the email you signed up with and we'll send you a reset link.",
  emailLabel: 'Email',
  emailPlaceholder: 'you@example.com',
  submit: 'Send reset link',
  submitting: 'Sending…',
  backToLogin: 'Back to sign in',
  successTitle: 'Check your email',
  successBody: 'If an account exists for this address, a reset link has been sent.',
  successHint: 'It can take a minute to arrive. Remember to check your spam folder.',
  resend: 'Send another link',
  errorInvalidEmail: 'Please enter a valid email address.',
  errorRateLimited: 'Too many attempts. Please wait a few minutes and try again.',
  errorNetwork: 'Network error. Please check your connection and try again.',
  errorGeneric: 'Something went wrong. Please try again.',
};

export default function ForgotPasswordPage() {
  const { resetPassword } = useAuth();

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary/10 via-background to-accent/10">
      <div className="fixed top-0 left-0 right-0 z-50 bg-background/80 backdrop-blur-lg border-b border-border">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            <Link href="/" className="flex items-center gap-2 group">
              <div className="relative w-10 h-10">
                <Image src="/logo.png" alt="Copperline Golf" fill className="object-contain" priority />
              </div>
              <span className="text-xl font-bold bg-gradient-copper bg-clip-text text-transparent group-hover:opacity-80 transition-opacity">
                Copperline Golf
              </span>
            </Link>
            <Link
              href="/login"
              className="text-sm font-medium text-primary hover:text-primary-600 transition-colors"
            >
              Sign In
            </Link>
          </div>
        </div>
      </div>

      <div className="pt-24 pb-12 px-4 flex items-center justify-center min-h-screen">
        <div className="w-full max-w-md">
          <Card variant="elevated" padding="lg" className="bg-white border-primary/20">
            <ForgotPasswordForm copy={COPY} resetPassword={resetPassword} />
          </Card>
        </div>
      </div>
    </div>
  );
}
