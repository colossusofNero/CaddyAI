import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { NextIntlClientProvider } from 'next-intl';
import { getLocale, getMessages } from 'next-intl/server';
import { AuthProvider } from "@/hooks/useAuth";
import GoogleAnalytics from "@/components/GoogleAnalytics";
import { Analytics } from "@vercel/analytics/next";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { generatePageMetadata, StructuredData, generateOrganizationSchema, generateMobileAppSchema } from "@/lib/seo";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  preload: true,
});

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
  themeColor: '#B87333',
};

export const metadata: Metadata = {
  ...generatePageMetadata({
    title: "Your AI Golf Caddy",
    description: "Get smart club recommendations powered by AI. Join 50,000+ golfers improving their game with real-time distance tracking, course mapping, and intelligent shot analysis.",
    keywords: [
      'golf caddy app',
      'AI golf assistant',
      'golf club recommendations',
      'golf GPS',
      'golf yardage app',
      'smart golf caddy',
    ],
  }),
  manifest: '/manifest.json',
  other: {
    'linkedin-domain-verify': '8963fd0d-6b92-4d93-9461-c0df4cdae20f',
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'default',
    title: 'Copperline Golf',
  },
  icons: {
    icon: '/icons/icon-192x192.png',
    apple: '/icons/icon-192x192.png',
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const locale = await getLocale();
  const messages = await getMessages();

  return (
    <html lang={locale} data-theme="dark">
      <head>
        <StructuredData data={generateOrganizationSchema()} />
        <StructuredData data={generateMobileAppSchema()} />
        <script
          src="https://unpkg.com/@elevenlabs/convai-widget-embed@0.10.0/dist/index.js"
          async
          type="text/javascript"
          crossOrigin="anonymous"
        />
      </head>
      <body
        className={`${inter.variable} font-sans antialiased`}
      >
        <GoogleAnalytics />
        <ErrorBoundary>
          <NextIntlClientProvider locale={locale} messages={messages}>
            <AuthProvider>{children}</AuthProvider>
          </NextIntlClientProvider>
        </ErrorBoundary>
        <Analytics />
      </body>
    </html>
  );
}
