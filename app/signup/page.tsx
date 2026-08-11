/**
 * Signup Page
 * User registration with email/password and Google Sign-In
 */

'use client';

import { useState, Suspense } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import Image from 'next/image';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Card, CardHeader, CardContent, CardFooter } from '@/components/ui/Card';
import { auth } from '@/lib/firebase';
import { trackAccountCreated } from '@/lib/analytics/funnelEvents';
import { tidyPromoCodeInput } from '@/lib/promoCode';
import { TRIAL_PERIOD_DAYS } from '@/lib/trialConfig';

// Validation schema
const signupSchema = z
  .object({
    displayName: z.string().min(2, 'Name must be at least 2 characters'),
    email: z.string().email('Please enter a valid email address'),
    password: z.string().min(8, 'Password must be at least 8 characters').regex(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/, 'Password must contain uppercase, lowercase, and number'),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords don't match",
    path: ['confirmPassword'],
  });

type SignupFormData = z.infer<typeof signupSchema>;

function SignupPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectTo = searchParams.get('redirect') || '/start-trial';
  const { signUp, signInWithGoogle, signInWithApple, error: authError, clearError } = useAuth();
  const [isLoading, setIsLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [appleLoading, setAppleLoading] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const [promoLoading, setPromoLoading] = useState(false);

  // Extract promo code from redirect URL if present
  const promoCode = (() => {
    try {
      const url = new URL(redirectTo, 'http://localhost');
      // Tidy only. This code came off a QR/chip and flows into /api/promo/redeem,
      // which resolves the canonical document ID itself (lib/promoCode.ts).
      return tidyPromoCodeInput(url.searchParams.get('code')) || null;
    } catch { return null; }
  })();

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<SignupFormData>({
    resolver: zodResolver(signupSchema),
  });

  // Handle email/password signup
  const onSubmit = async (data: SignupFormData) => {
    try {
      setIsLoading(true);
      clearError();
      await signUp(data.email, data.password, data.displayName);
      // Email signup always creates a new account, so isNewUser is true by
      // construction. The milestone guard still prevents a double count.
      void trackAccountCreated('email', { isNewUser: true, user: auth?.currentUser });
      setShowSuccess(true);
    } catch {
      // Error is handled by useAuth
    } finally {
      setIsLoading(false);
    }
  };

  // Handle Google Sign-In
  const handleGoogleSignIn = async () => {
    try {
      setGoogleLoading(true);
      clearError();
      const { isNewUser } = await signInWithGoogle();
      void trackAccountCreated('google', { isNewUser, user: auth?.currentUser });
      router.push(redirectTo);
    } catch {
      // Error is handled by useAuth
    } finally {
      setGoogleLoading(false);
    }
  };

  // Handle Apple Sign-In
  const handleAppleSignIn = async () => {
    try {
      setAppleLoading(true);
      clearError();
      const { isNewUser } = await signInWithApple();
      void trackAccountCreated('apple', { isNewUser, user: auth?.currentUser });
      router.push(redirectTo);
    } catch {
      // Error is handled by useAuth
    } finally {
      setAppleLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary/10 via-background to-accent/10">
      {/* Top Navigation Menu */}
      <div className="fixed top-0 left-0 right-0 z-50 bg-background/80 backdrop-blur-lg border-b border-border">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            {/* Logo */}
            <Link href="/" className="flex items-center gap-2 group">
              <div className="relative w-10 h-10">
                <Image
                  src="/logo.png"
                  alt="Copperline Golf Logo"
                  fill
                  className="object-contain"
                  priority
                />
              </div>
              <span className="text-xl font-bold bg-gradient-copper bg-clip-text text-transparent group-hover:opacity-80 transition-opacity">
                Copperline Golf
              </span>
            </Link>

            {/* Navigation Links */}
            <div className="flex items-center gap-4">
              <Link
                href="/"
                className="text-sm font-medium text-foreground-secondary hover:text-primary transition-colors"
              >
                Home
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
      </div>

      {/* Main Content */}
      <div className="pt-24 pb-12 px-4 flex items-center justify-center min-h-screen">
        <div className="w-full max-w-md">

        <Card variant="elevated" padding="lg" className="bg-white border-primary/20">
          <h1 className="sr-only">Create Your Copperline Golf Account</h1>
          <CardHeader
            title="Create your account"
            description={`Start your ${TRIAL_PERIOD_DAYS}-day free Pro trial today`}
          />

          {/* Free Trial Banner */}
          <div className="bg-primary/10 border border-primary/20 rounded-lg p-4 mb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-primary/20 rounded-full flex items-center justify-center flex-shrink-0">
                <svg className="w-5 h-5 text-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </div>
              <div>
                <p className="font-semibold text-primary">{TRIAL_PERIOD_DAYS}-Day Free Trial Available</p>
                <p className="text-sm text-text-secondary">Create your account, then start your free Pro trial.</p>
              </div>
            </div>
          </div>

          <CardContent>
            {/* Success message */}
            {showSuccess && (
              <div className="text-center py-6">
                <div className="w-16 h-16 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
                  <svg className="w-8 h-8 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                </div>
                <h3 className="text-xl font-bold mb-2" style={{ color: '#111827' }}>Account Created!</h3>
                <p className="text-gray-600 mb-6">
                  {promoCode
                    ? 'Your account is ready. Set up your payment to activate your free year.'
                    : 'Your account is ready. Continue to set up your subscription.'}
                </p>
                {authError && (
                  <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg mb-4 text-sm">
                    {authError}
                  </div>
                )}
                <button
                  onClick={async () => {
                    if (promoCode) {
                      // Go directly to Stripe Checkout with promo code
                      try {
                        setPromoLoading(true);
                        const { auth } = await import('@/lib/firebase');
                        const idToken = await auth?.currentUser?.getIdToken();
                        if (!idToken) {
                          // Auth not ready yet, use full navigation as fallback
                          window.location.href = `/redeem?code=${promoCode}`;
                          return;
                        }
                        const response = await fetch('/api/promo/redeem', {
                          method: 'POST',
                          headers: {
                            'Content-Type': 'application/json',
                            'Authorization': `Bearer ${idToken}`,
                          },
                          body: JSON.stringify({
                            code: promoCode,
                            billingPeriod: 'annual',
                            customerEmail: auth?.currentUser?.email,
                            successUrl: `${window.location.origin}/dashboard?promo_redeemed=true`,
                            cancelUrl: `${window.location.origin}/redeem?code=${promoCode}&canceled=true`,
                          }),
                        });
                        const result = await response.json();
                        if (result.success && result.url) {
                          window.location.href = result.url;
                        } else {
                          // Fallback to redeem page
                          window.location.href = `/redeem?code=${promoCode}`;
                        }
                      } catch {
                        window.location.href = `/redeem?code=${promoCode}`;
                      } finally {
                        setPromoLoading(false);
                      }
                    } else {
                      window.location.href = redirectTo;
                    }
                  }}
                  disabled={promoLoading}
                  className="w-full py-3 px-6 rounded-lg text-center font-medium text-white"
                  style={{ backgroundColor: '#B87333' }}
                >
                  {promoLoading ? 'Setting up...' : promoCode ? 'Activate Your Free Year' : 'Continue'}
                </button>
              </div>
            )}

            {/* Error message */}
            {authError && !showSuccess && (
              <div className="bg-error bg-opacity-10 border border-error text-error px-4 py-3 rounded-lg mb-4 flex items-start gap-2">
                <svg
                  className="w-5 h-5 mt-0.5 flex-shrink-0"
                  fill="currentColor"
                  viewBox="0 0 20 20"
                >
                  <path
                    fillRule="evenodd"
                    d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z"
                    clipRule="evenodd"
                  />
                </svg>
                <span className="text-sm">{authError}</span>
              </div>
            )}

            {/* Signup form */}
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
              <Input
                label="Full Name"
                type="text"
                placeholder="John Doe"
                error={errors.displayName?.message}
                fullWidth
                {...register('displayName')}
                icon={
                  <svg
                    className="w-5 h-5"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"
                    />
                  </svg>
                }
              />

              <Input
                label="Email"
                type="email"
                placeholder="you@example.com"
                error={errors.email?.message}
                fullWidth
                {...register('email')}
                icon={
                  <svg
                    className="w-5 h-5"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M16 12a4 4 0 10-8 0 4 4 0 008 0zm0 0v1.5a2.5 2.5 0 005 0V12a9 9 0 10-9 9m4.5-1.206a8.959 8.959 0 01-4.5 1.207"
                    />
                  </svg>
                }
              />

              <Input
                label="Password"
                type="password"
                placeholder="••••••••"
                error={errors.password?.message}
                helperText="At least 6 characters"
                fullWidth
                {...register('password')}
                icon={
                  <svg
                    className="w-5 h-5"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
                    />
                  </svg>
                }
              />

              <Input
                label="Confirm Password"
                type="password"
                placeholder="••••••••"
                error={errors.confirmPassword?.message}
                fullWidth
                {...register('confirmPassword')}
                icon={
                  <svg
                    className="w-5 h-5"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                    />
                  </svg>
                }
              />

              <Button
                type="submit"
                fullWidth
                loading={isLoading}
                disabled={isLoading || googleLoading || appleLoading || showSuccess}
                className="!bg-[#B87333] !text-white !border-2 !border-[#B87333] hover:!bg-[#8B4513] hover:!border-[#8B4513]"
              >
                Create Account
              </Button>
            </form>

            {/* Divider */}
            <div className="relative my-6">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-neutral-300"></div>
              </div>
              <div className="relative flex justify-center text-sm">
                <span className="px-3 bg-white text-text-secondary">
                  Or continue with
                </span>
              </div>
            </div>

            {/* Social Sign-In */}
            <div className="space-y-3">
              {/* Google Sign-In */}
              <Button
                type="button"
                variant="outline"
                fullWidth
                loading={googleLoading}
                disabled={isLoading || googleLoading || appleLoading || showSuccess}
                onClick={handleGoogleSignIn}
                className="!border-2 !border-[#d1d5db] !text-[#374151] !bg-white hover:!border-[#B87333] hover:!bg-[#B87333]/5"
                icon={
                  <svg className="w-5 h-5" viewBox="0 0 24 24">
                    <path
                      fill="#4285F4"
                      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                    />
                    <path
                      fill="#FBBC04"
                      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                    />
                  </svg>
                }
              >
                Sign up with Google
              </Button>

              {/* Apple Sign-In */}
              <Button
                type="button"
                variant="outline"
                fullWidth
                loading={appleLoading}
                disabled={isLoading || googleLoading || appleLoading || showSuccess}
                onClick={handleAppleSignIn}
                className="!border-2 !border-[#1a1a1a] !bg-[#1a1a1a] !text-white hover:!bg-[#333] hover:!border-[#333]"
                icon={
                  <svg className="w-5 h-5 text-white" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M17.05 20.28c-.98.95-2.05.88-3.08.4-1.09-.5-2.08-.48-3.24 0-1.44.62-2.2.44-3.06-.4C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09l.01-.01zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z"/>
                  </svg>
                }
              >
                Sign up with Apple
              </Button>
            </div>
          </CardContent>

          <CardFooter className="justify-center">
            <p className="text-text-secondary text-sm">
              Already have an account?{' '}
              <Link
                href="/login"
                className="text-primary hover:text-primary-600 font-medium transition-colors"
              >
                Sign in
              </Link>
            </p>
          </CardFooter>
        </Card>

        {/* Footer */}
        <p className="text-center text-text-muted text-sm mt-8">
          By creating an account, you agree to our{' '}
          <Link href="/terms" className="text-primary hover:underline">
            Terms of Service
          </Link>{' '}
          and{' '}
          <Link href="/privacy" className="text-primary hover:underline">
            Privacy Policy
          </Link>
        </p>
        </div>
      </div>
    </div>
  );
}

export default function SignupPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-primary"></div>
      </div>
    }>
      <SignupPageContent />
    </Suspense>
  );
}
