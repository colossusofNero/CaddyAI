/**
 * The privacy policy, shared by /privacy and /[locale]/privacy so the two
 * can't drift apart. Keep it in step with what the app and site really do: when
 * a new company gets user data, or something new is stored, it goes in here and
 * in the App Store and Google Play privacy forms.
 */

'use client';

import Link from 'next/link';
import { motion } from 'framer-motion';
import { Navigation } from '@/components/Navigation';
import { Footer } from '@/components/Footer';
import { Shield, Lock, Eye, Database, Clock, Bot } from 'lucide-react';

export function PrivacyPolicy() {
  return (
    <div className="min-h-screen bg-background">
      <Navigation />

      {/* Hero Section */}
      <section className="pt-32 pb-20 lg:pt-40 lg:pb-20 bg-gradient-to-b from-primary/5 to-background">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6 }}
            className="text-center"
          >
            <div className="inline-flex items-center gap-2 bg-primary/10 text-primary px-4 py-2 rounded-full mb-6">
              <Shield className="w-4 h-4" />
              <span className="text-sm font-semibold">Privacy Policy</span>
            </div>

            <h1 className="text-4xl lg:text-6xl font-bold text-text-primary mb-6">
              Your Privacy Matters
            </h1>

            <p className="text-lg text-text-secondary mb-4">
              Last Updated: December 23, 2026
            </p>
          </motion.div>
        </div>
      </section>

      {/* Content Section */}
      <section className="py-20 lg:py-32">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            className="prose prose-lg max-w-none"
          >
            <div className="bg-white rounded-2xl p-8 lg:p-12 shadow-lg space-y-8">
              {/* Introduction */}
              <div>
                <h2 className="text-3xl font-bold text-text-primary mb-4 flex items-center gap-3">
                  <Shield className="w-8 h-8 text-primary" />
                  Introduction
                </h2>
                <p className="text-text-secondary leading-relaxed">
                  Copperline Golf, Inc. ("we," "our," or "us") is committed to
                  protecting your privacy. This Privacy Policy explains how we
                  collect, use, disclose, and safeguard your information when
                  you use our mobile app, our website, and our services.
                </p>
              </div>

              {/* Information We Collect */}
              <div>
                <h2 className="text-3xl font-bold text-text-primary mb-4 flex items-center gap-3">
                  <Database className="w-8 h-8 text-primary" />
                  Information We Collect
                </h2>
                <div className="space-y-4 text-text-secondary leading-relaxed">
                  <div>
                    <h3 className="text-xl font-semibold text-text-primary mb-2">
                      Personal Information
                    </h3>
                    <ul className="list-disc pl-6 space-y-2">
                      <li>Name and email address</li>
                      <li>Account credentials</li>
                      <li>
                        Your mobile number, if you ask us to text you a scorecard
                      </li>
                      <li>Profile information (handicap, club preferences)</li>
                      <li>Payment information (processed by third-party providers)</li>
                    </ul>
                  </div>
                  <div>
                    <h3 className="text-xl font-semibold text-text-primary mb-2">
                      Usage Data
                    </h3>
                    <ul className="list-disc pl-6 space-y-2">
                      <li>Golf rounds, scores, and shot data</li>
                      <li>Club distances and performance metrics</li>
                      <li>
                        Precise GPS location while you use the app, saved with
                        your shots
                      </li>
                      <li>Device information and app usage statistics</li>
                      <li>Purchase and subscription history</li>
                    </ul>
                  </div>
                  <div>
                    <h3 className="text-xl font-semibold text-text-primary mb-2">
                      Voice, Pictures, and Signatures
                    </h3>
                    <ul className="list-disc pl-6 space-y-2">
                      <li>
                        Your voice when you talk to the AI caddie, and a text
                        record of what was said
                      </li>
                      <li>Photos of paper scorecards you choose to scan</li>
                      <li>The signature you draw to finish a group round</li>
                      <li>
                        The scorecard picture made after a group round, which
                        shows the players&apos; names and scores. Anyone with its
                        link can open it.
                      </li>
                    </ul>
                  </div>
                  <div>
                    <h3 className="text-xl font-semibold text-text-primary mb-2">
                      Other Golfers in Your Group
                    </h3>
                    <p>
                      If you keep score for others, we store the names and scores
                      you enter for them, and their contact details if you use
                      them to send a scorecard.
                    </p>
                  </div>
                </div>
              </div>

              {/* How We Use Your Information */}
              <div>
                <h2 className="text-3xl font-bold text-text-primary mb-4 flex items-center gap-3">
                  <Eye className="w-8 h-8 text-primary" />
                  How We Use Your Information
                </h2>
                <div className="text-text-secondary leading-relaxed">
                  <p className="mb-4">We use the information we collect to:</p>
                  <ul className="list-disc pl-6 space-y-2">
                    <li>Provide and improve our club recommendation services</li>
                    <li>Process your transactions and manage your account</li>
                    <li>Analyze and enhance app performance</li>
                    <li>Send you updates, newsletters, and promotional materials (with your consent)</li>
                    <li>Provide customer support and respond to your inquiries</li>
                    <li>Comply with legal obligations</li>
                  </ul>
                </div>
              </div>

              {/* AI Features */}
              <div>
                <h2 className="text-3xl font-bold text-text-primary mb-4 flex items-center gap-3">
                  <Bot className="w-8 h-8 text-primary" />
                  AI Features
                </h2>
                <div className="text-text-secondary leading-relaxed space-y-4">
                  <p>
                    Copperline Golf uses artificial intelligence. The voice
                    caddie is an AI, not a person.
                  </p>
                  <ul className="list-disc pl-6 space-y-2">
                    <li>
                      <strong>Voice caddie:</strong> your voice, the name on your
                      profile, your handicap, and details of your shot and the
                      hole are sent to ElevenLabs, which runs the voice service.
                      We save a text record of the conversation in your account.
                    </li>
                    <li>
                      <strong>Scorecard scanning:</strong> the photo, including
                      the names and scores on it, is sent to Anthropic to be
                      read.
                    </li>
                    <li>
                      <strong>Shot review:</strong> shot positions, clubs, and
                      scores from a hole may be sent to Anthropic to work out
                      which shots you really played. Your name is not included.
                    </li>
                  </ul>
                  <p>
                    The app asks for your permission before it sends your voice or
                    a scorecard photo to these companies. You can turn that off in
                    the app under Settings, Sharing with AI. The rest of the app
                    works without it.
                  </p>
                  <p>
                    AI can be wrong. Its advice is for golf only and is not
                    medical, legal, or safety advice. Use your own judgment.
                  </p>
                </div>
              </div>

              {/* Data Security */}
              <div>
                <h2 className="text-3xl font-bold text-text-primary mb-4 flex items-center gap-3">
                  <Lock className="w-8 h-8 text-primary" />
                  Data Security
                </h2>
                <p className="text-text-secondary leading-relaxed">
                  We implement industry-standard security measures to protect
                  your personal information, including encryption, secure
                  servers, and regular security audits. However, no method of
                  transmission over the Internet is 100% secure, and we cannot
                  guarantee absolute security.
                </p>
              </div>

              {/* Data Sharing */}
              <div>
                <h2 className="text-3xl font-bold text-text-primary mb-4">
                  Data Sharing and Disclosure
                </h2>
                <div className="text-text-secondary leading-relaxed">
                  <p className="mb-4">
                    These companies handle data for us so the app and website can
                    work:
                  </p>
                  <ul className="list-disc pl-6 space-y-2 mb-6">
                    <li>
                      <strong>Google:</strong> accounts, database, file storage,
                      maps, sign-in, analytics, and Google Play purchases
                    </li>
                    <li>
                      <strong>Apple:</strong> sign-in, App Store purchases, and
                      weather for your location
                    </li>
                    <li>
                      <strong>ElevenLabs and Anthropic:</strong> the AI features
                      described above
                    </li>
                    <li>
                      <strong>RevenueCat and Stripe:</strong> subscriptions and
                      payments. Your card number goes to Apple, Google, or Stripe,
                      never to us.
                    </li>
                    <li>
                      <strong>Loops and SendGrid:</strong> email
                    </li>
                    <li>
                      <strong>Twilio:</strong> scorecard text messages
                    </li>
                    <li>
                      <strong>iGolf:</strong> golf course data and maps
                    </li>
                    <li>
                      <strong>OpenWeather and Open-Meteo:</strong> weather and
                      elevation for the location you are playing
                    </li>
                    <li>
                      <strong>Vercel and Render:</strong> hosting for our website
                      and support tools
                    </li>
                  </ul>
                  <p className="mb-4">We may also share information:</p>
                  <ul className="list-disc pl-6 space-y-2">
                    <li>
                      <strong>Legal Requirements:</strong> When required by law
                      or to protect our rights and safety
                    </li>
                    <li>
                      <strong>Business Transfers:</strong> In connection with a
                      merger, acquisition, or sale of assets
                    </li>
                  </ul>
                  <p className="mt-4">
                    We do not sell your personal information to third parties.
                  </p>
                </div>
              </div>

              {/* SMS / Text Messaging */}
              <div>
                <h2 className="text-3xl font-bold text-text-primary mb-4">
                  SMS / Text Messaging
                </h2>
                <div className="text-text-secondary leading-relaxed space-y-4">
                  <p>
                    If you opt in, Copperline Golf sends you a one-time
                    transactional text message containing a link to your group
                    scorecard after a round. You opt in within the Copperline
                    Golf mobile app by entering your mobile number and agreeing
                    to receive the message; texting a keyword is not required.
                    Message frequency is approximately one message per round you
                    play. Message and data rates may apply.
                  </p>
                  <p>
                    <strong>
                      We do not sell, rent, or share your mobile number with any
                      third party for that party&apos;s marketing.
                    </strong>{' '}
                    Your number is used only to deliver your scorecard, and your
                    consent is recorded with a timestamp.
                  </p>
                  <p>
                    Reply <strong>STOP</strong> to any message to unsubscribe at
                    any time, or <strong>HELP</strong> for help. Full program
                    details are available at{' '}
                    <Link href="/sms" className="text-primary hover:underline">
                      copperlinegolf.com/sms
                    </Link>
                    .
                  </p>
                </div>
              </div>

              {/* Your Rights */}
              <div>
                <h2 className="text-3xl font-bold text-text-primary mb-4">
                  Your Privacy Rights
                </h2>
                <div className="text-text-secondary leading-relaxed">
                  <p className="mb-4">You have the right to:</p>
                  <ul className="list-disc pl-6 space-y-2">
                    <li>Access and review your personal information</li>
                    <li>Request correction of inaccurate data</li>
                    <li>Request deletion of your account and data</li>
                    <li>Opt-out of marketing communications</li>
                    <li>Export your data in a portable format</li>
                  </ul>
                  <p className="mt-4">
                    To exercise these rights, contact us at{' '}
                    <a
                      href="mailto:privacy@copperlinegolf.com"
                      className="text-primary hover:underline"
                    >
                      privacy@copperlinegolf.com
                    </a>
                  </p>
                </div>
              </div>

              {/* Data Retention */}
              <div>
                <h2 className="text-3xl font-bold text-text-primary mb-4 flex items-center gap-3">
                  <Clock className="w-8 h-8 text-primary" />
                  Data Retention
                </h2>
                <p className="text-text-secondary leading-relaxed">
                  We keep your information while your account is open. When you
                  delete your account, we delete your profile, rounds, AI
                  conversation records, scorecard photos, signatures, and round
                  pictures. On a scorecard you share with other golfers, your name
                  is removed and the scores stay for them. Backups can take up to
                  90 days to clear, and we keep payment records for as long as the
                  law requires.
                </p>
                <p className="text-text-secondary leading-relaxed mt-4">
                  ElevenLabs may hold its own copy of a voice conversation for a
                  time. Email us if you want us to have yours removed.
                </p>
                <p className="text-text-secondary leading-relaxed mt-4">
                  To delete your account, open Settings in the app and choose
                  Delete Account, or email us from the address on your account.
                </p>
              </div>

              {/* Children's Privacy */}
              <div>
                <h2 className="text-3xl font-bold text-text-primary mb-4">
                  Children's Privacy
                </h2>
                <p className="text-text-secondary leading-relaxed">
                  Our services are not intended for users under 13 years of age.
                  We do not knowingly collect personal information from children
                  under 13. If you believe we have collected information from a
                  child, please contact us immediately.
                </p>
              </div>

              {/* Changes to Policy */}
              <div>
                <h2 className="text-3xl font-bold text-text-primary mb-4">
                  Changes to This Policy
                </h2>
                <p className="text-text-secondary leading-relaxed">
                  We may update this Privacy Policy from time to time. We will
                  notify you of significant changes via email or through the app.
                  Your continued use of our services after changes constitutes
                  acceptance of the updated policy.
                </p>
              </div>

              {/* Contact */}
              <div className="bg-primary/5 rounded-xl p-6">
                <h2 className="text-2xl font-bold text-text-primary mb-4">
                  Contact Us
                </h2>
                <p className="text-text-secondary leading-relaxed mb-4">
                  If you have questions about this Privacy Policy or our data
                  practices, please contact us:
                </p>
                <div className="space-y-2 text-text-secondary">
                  <p>
                    <strong>Email:</strong>{' '}
                    <a
                      href="mailto:privacy@copperlinegolf.com"
                      className="text-primary hover:underline"
                    >
                      privacy@copperlinegolf.com
                    </a>
                  </p>
                  <p>
                    <strong>Address:</strong> Copperline Golf, Inc.,
                    Scottsdale, AZ 85260
                  </p>
                </div>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      <Footer />
    </div>
  );
}
