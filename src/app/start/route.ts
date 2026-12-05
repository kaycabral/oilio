import { getSessionUser } from '@/shared/auth/session'
import { resolvePostAuthDestination } from '@/shared/identity/post-auth-destination'
import { NextResponse, type NextRequest } from 'next/server'

export async function GET(request: NextRequest): Promise<NextResponse> {
  const session = await getSessionUser()
  const destination = session ? await resolvePostAuthDestination(session.uid) : '/login'
  return NextResponse.redirect(new URL(destination, request.url))
}
