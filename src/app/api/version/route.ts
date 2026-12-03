import { appVersion } from '@/shared/app-version'
import { connection, NextResponse } from 'next/server'

export async function GET() {
  await connection()
  return NextResponse.json(
    { version: appVersion() },
    { headers: { 'Cache-Control': 'no-store, max-age=0' } },
  )
}
