import { HydrationMarker } from '@/components/hydration-marker'
import { metadataBase } from '@/shared/metadata-base'
import { ThemeProvider, Toaster } from '@cbrl/design'
import { WebAnalytics } from '@cbrl/next/analytics'
import type { Metadata, Viewport } from 'next'
import './globals.css'

const MOBILE_TOAST_OFFSET = {
  top: 'calc(env(safe-area-inset-top) + 16px)',
  right: 'calc(env(safe-area-inset-right) + 16px)',
  bottom: 'calc(env(safe-area-inset-bottom) + 16px)',
  left: 'calc(env(safe-area-inset-left) + 16px)',
}

const ANALYTICS_REDACTED_ROUTES = [
  '/catalog/new',
  '/plans/new',
  '/subscriptions/new',
  '/units/new',
  '/catalog/[id]',
  '/invites/[orgId]/[inviteId]',
  '/orders/[id]',
  '/plans/[id]',
  '/subscriptions/[id]',
  '/team/[userId]',
  '/units/[id]',
]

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
      <body className="antialiased">
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
          {children}
          <Toaster mobileOffset={MOBILE_TOAST_OFFSET} />
        </ThemeProvider>
        <HydrationMarker />
        {process.env.VERCEL_ENV === 'production' ? (
          <WebAnalytics redactRoutes={ANALYTICS_REDACTED_ROUTES} />
        ) : null}
      </body>
    </html>
  )
}
