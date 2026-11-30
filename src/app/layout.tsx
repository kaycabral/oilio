import { DebugErrorOverlay } from '@/components/debug-error-overlay'
import { metadataBase } from '@/shared/metadata-base'
import { ThemeProvider, Toaster } from '@cbrl/design'
import { WebAnalytics } from '@cbrl/next/analytics'
import type { Metadata, Viewport } from 'next'
import { Geist, Geist_Mono } from 'next/font/google'
import './globals.css'

const ANALYTICS_REDACTED_ROUTES = [
  '/catalog/new',
  '/plans/new',
  '/subscriptions/new',
  '/units/new',
  '/catalog/[id]',
  '/customers/[id]',
  '/invites/[orgId]/[inviteId]',
  '/orders/[id]',
  '/plans/[id]',
  '/subscriptions/[id]',
  '/team/[userId]',
  '/units/[id]',
]

const geistSans = Geist({ variable: '--font-sans', subsets: ['latin'] })
const geistMono = Geist_Mono({ variable: '--font-mono', subsets: ['latin'] })

export const metadata: Metadata = {
  metadataBase: metadataBase(),
  applicationName: 'Oilio',
  title: 'Oilio',
  description:
    'Plataforma de gestão para negócios de serviço recorrente: agenda, assinatura e comissões.',
  appleWebApp: {
    capable: true,
    title: 'Oilio',
    statusBarStyle: 'default',
  },
  openGraph: {
    type: 'website',
    locale: 'pt_BR',
    siteName: 'Oilio',
    title: 'Oilio',
    description:
      'Plataforma de gestão para negócios de serviço recorrente: agenda, assinatura e comissões.',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Oilio',
    description:
      'Plataforma de gestão para negócios de serviço recorrente: agenda, assinatura e comissões.',
  },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#0a0a0a' },
  ],
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" suppressHydrationWarning>
      <body className={`${geistSans.variable} ${geistMono.variable} antialiased`}>
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
          {children}
          <Toaster />
          <DebugErrorOverlay />
        </ThemeProvider>
        {process.env.VERCEL_ENV === 'production' ? (
          <WebAnalytics redactRoutes={ANALYTICS_REDACTED_ROUTES} />
        ) : null}
      </body>
    </html>
  )
}
