/**
 * Forgot Password Page — localized.
 *
 * Thin wrapper: all behaviour lives in `components/auth/ForgotPasswordForm.tsx` so
 * the privacy and error-mapping rules cannot drift from the non-localized route.
 */

'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useTranslations } from 'next-intl';
import { useAuth } from '@/hooks/useAuth';
import { Card } from '@/components/ui/Card';
import { ForgotPasswordForm, type ForgotPasswordCopy } from '@/components/auth/ForgotPasswordForm';

export default function ForgotPasswordPage() {
  const t = useTranslations('marketing.forgotPassword');
  const { resetPassword } = useAuth();

  const copy: ForgotPasswordCopy = {
    title: t('title'),
    description: t('description'),
    emailLabel: t('emailLabel'),
    emailPlaceholder: t('emailPlaceholder'),
    submit: t('submit'),
    submitting: t('submitting'),
    backToLogin: t('backToLogin'),
    successTitle: t('successTitle'),
    successBody: t('successBody'),
    successHint: t('successHint'),
    resend: t('resend'),
    errorInvalidEmail: t('errorInvalidEmail'),
    errorRateLimited: t('errorRateLimited'),
    errorNetwork: t('errorNetwork'),
    errorGeneric: t('errorGeneric'),
  };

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
          </div>
        </div>
      </div>

      <div className="pt-24 pb-12 px-4 flex items-center justify-center min-h-screen">
        <div className="w-full max-w-md">
          <Card variant="elevated" padding="lg" className="bg-white border-primary/20">
            <ForgotPasswordForm copy={copy} resetPassword={resetPassword} />
          </Card>
        </div>
      </div>
    </div>
  );
}
