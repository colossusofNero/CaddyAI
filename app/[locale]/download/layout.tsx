import { Metadata } from 'next';
import { APP_STORE_ID, APP_STORE_URL } from '@/lib/appLinks';

export const metadata: Metadata = {
  title: 'Download Copperline Golf - AI Golf Caddy App for iPhone & Apple Watch',
  description:
    'Download Copperline Golf for free on iPhone and Apple Watch. Get AI-powered club recommendations, real-time weather data, GPS course maps, and performance tracking to improve your golf game.',
  keywords: [
    'Copperline Golf app',
    'golf app download',
    'AI golf caddy',
    'golf GPS app',
    'club selection app',
    'golf statistics app',
    'iPhone golf app',
    'Apple Watch golf app',
    'golf course GPS',
    'golf shot tracking',
  ],
  openGraph: {
    title: 'Download Copperline Golf - Your AI Golf Caddy',
    description:
      'Transform your golf game with AI-powered recommendations. Download free on iPhone.',
    type: 'website',
    url: 'https://copperlinegolf.com/download',
    images: [
      {
        url: '/images/og-download.jpg',
        width: 1200,
        height: 630,
        alt: 'Copperline Golf Mobile App',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Download Copperline Golf - AI Golf Caddy App',
    description:
      'Get AI-powered club recommendations on the course. Free download for iPhone.',
    images: ['/images/twitter-download.jpg'],
  },
  alternates: {
    canonical: 'https://copperlinegolf.com/download',
  },
  other: {
    'apple-itunes-app': `app-id=${APP_STORE_ID}`,
  },
};

export default function DownloadLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // Schema.org JSON-LD for Mobile Application
  const schemaData = {
    '@context': 'https://schema.org',
    '@type': 'MobileApplication',
    name: 'Copperline Golf',
    applicationCategory: 'SportsApplication',
    operatingSystem: 'iOS 16.0+, watchOS 10.0+',
    offers: {
      '@type': 'Offer',
      price: '0',
      priceCurrency: 'USD',
    },
    description:
      'Copperline Golf is an AI-powered golf caddy app that provides smart club recommendations, real-time weather data, GPS course maps, and comprehensive performance tracking.',
    screenshot: [
      'https://copperlinegolf.com/images/app/screenshot-1.jpg',
      'https://copperlinegolf.com/images/app/screenshot-2.jpg',
      'https://copperlinegolf.com/images/app/screenshot-3.jpg',
    ],
    downloadUrl: APP_STORE_URL,
    installUrl: APP_STORE_URL,
    author: {
      '@type': 'Organization',
      name: 'Copperline Golf',
      url: 'https://copperlinegolf.com',
    },
    publisher: {
      '@type': 'Organization',
      name: 'Copperline Golf',
      url: 'https://copperlinegolf.com',
    },
    softwareVersion: '1.0',
    datePublished: '2025-01-01',
    dateModified: '2025-10-21',
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(schemaData) }}
      />
      {children}
    </>
  );
}
