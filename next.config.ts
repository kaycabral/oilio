import { cspDirectives, devOrigins, withSecurityHeaders } from '@cbrl/next/config'
import { withSentryConfig } from '@sentry/nextjs/config'
import type { NextConfig } from 'next'
import { createHash } from 'node:crypto'

// Defense in depth. The browser only talks to Supabase Auth
// (Google sign-in is a full-page redirect: no Google script or frame) and to
// same-origin routes (Sentry goes through /monitoring-tunnel). Stripe Checkout
// and the Billing Portal are top-level redirects after a form post. The CSP
// ships report-only (violations reach /api/csp-report) until it has run clean
// in production.
const supabaseOrigin = process.env.NEXT_PUBLIC_SUPABASE_URL
  ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin
  : 'https://*.supabase.co'

const leadQrDestination = process.env.NEXT_PUBLIC_SUPABASE_URL
  ? `${new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin}/functions/v1/lead-qr?store=:store`
  : '/?utm_source=nfce&utm_medium=qr&utm_campaign=danfe&utm_content=:store'

const buildSha = [process.env.VERCEL_GIT_COMMIT_SHA, process.env.GITHUB_SHA].find(Boolean)
const appVersion = buildSha
  ? createHash('sha256').update(`oilio:${buildSha}`).digest('hex').slice(0, 16)
  : undefined

const nextConfig: NextConfig = {
  env: { NEXT_PUBLIC_APP_VERSION: appVersion },
  cacheComponents: true,
  partialPrefetching: true,
  experimental: { staleTimes: { dynamic: 30 } },
  typedRoutes: true,
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
  // Pin the dev overlay to the bottom-right (default is bottom-left, which
  // overlaps the app's own bottom-left UI in dev).
  devIndicators: { position: 'bottom-right' },
  redirects: async () => [
    {
      source: '/n/:store([a-z0-9-]{1,64})',
      destination: leadQrDestination,
      permanent: false,
    },
  ],
  // Next dev blocks cross-origin requests to /_next/* by default — when the
  // requesting origin isn't allowlisted, HMR/RSC streams land on the wrong origin
  // and React hydration silently stalls (click handlers never attach: the page
  // renders but every button is inert). So allow every host we reach the dev
  // server by: 127.0.0.1 (Playwright), <host>.local (mDNS), and the machine's
  // current LAN IPs (phone/tablet testing by IP — resolved live so DHCP changes
  // don't break it). See incident: LAN smoke login "did nothing" (#1273).
  allowedDevOrigins: process.env.NODE_ENV === 'production' ? [] : devOrigins(),
}

export default withSentryConfig(
  withSecurityHeaders(nextConfig, {
    csp: cspDirectives({
      'connect-src': [supabaseOrigin],
      'form-action': [
        supabaseOrigin,
        'https://checkout.stripe.com',
        'https://billing.stripe.com',
        'https://accounts.google.com',
      ],
    }),
    cspMode: 'report-only',
    reportPath: '/api/csp-report',
  }),
  {
    org: process.env.SENTRY_ORG,
    project: process.env.SENTRY_PROJECT,
    authToken: process.env.SENTRY_AUTH_TOKEN,
    silent: !process.env.CI,
    tunnelRoute: '/monitoring-tunnel',
    sourcemaps: { deleteSourcemapsAfterUpload: true },
    telemetry: false,
  },
)
