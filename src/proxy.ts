import { getPublicOrgVisibility } from '@/features/self-book/adapters/public-page-visibility'
import {
  isPublicPageNotFound,
  publicPageFromPath,
} from '@/features/self-book/core/public-page-gate'
import { logger } from '@cbrl/log'
import { refreshSession } from '@cbrl/supabase/proxy'
import { NextResponse, type NextRequest } from 'next/server'

export async function proxy(request: NextRequest) {
  let refreshFailed = false
  const { response, claims } = await refreshSession(request, {
    onError: (err) => {
      refreshFailed = true
      logger.warn('session refresh failed', {
        scope: 'auth',
        error: err instanceof Error ? err.name : 'unknown',
      })
    },
  })

  if (isLandingVisit(request)) {
    if (claims === null) {
      if (!refreshFailed) clearSessionCookies(request, response)
      return response
    }
    const start = NextResponse.redirect(new URL('/start', request.url))
    for (const cookie of response.cookies.getAll()) start.cookies.set(cookie)
    return start
  }

  const target = request.method === 'GET' ? publicPageFromPath(request.nextUrl.pathname) : null
  if (target === null) return response
  if (!(await isPublicPageNotFound(target, { lookup: getPublicOrgVisibility }))) return response

  const notFound = NextResponse.rewrite(new URL('/_not-found', request.url), { status: 404 })
  for (const cookie of response.cookies.getAll()) notFound.cookies.set(cookie)
  return notFound
}

const SIGNED_IN_REDIRECTED_PAGES: ReadonlySet<string> = new Set(['/', '/pricing'])

function isLandingVisit(request: NextRequest): boolean {
  return (
    request.method === 'GET' &&
    SIGNED_IN_REDIRECTED_PAGES.has(request.nextUrl.pathname) &&
    !request.nextUrl.searchParams.has('home')
  )
}
const SESSION_COOKIE = /^sb-.+-auth-token(\.\d+)?$/

function clearSessionCookies(request: NextRequest, response: NextResponse): void {
  for (const { name } of request.cookies.getAll()) {
    if (SESSION_COOKIE.test(name)) response.cookies.delete(name)
  }
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|monitoring-tunnel|api/webhooks|api/csp-report|favicon.ico|manifest.webmanifest|sw.js|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico)$).*)',
  ],
}
