import { generateHourlyNotifications } from '@/features/notifications/adapters/generate-hourly'
import { flagNotFound } from '@/shared/api-flags'
import { isAuthorizedCron } from '@/shared/cron-auth'
import { serviceDb } from '@/shared/db/service'
import { logger, withRequestContext } from '@cbrl/log'
import { NextResponse } from 'next/server'

async function postHandler(request: Request) {
  const disabled = flagNotFound('notifications')
  if (disabled) return disabled

  if (!isAuthorizedCron(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const created = await generateHourlyNotifications(serviceDb()).catch((error: unknown) => {
    logger.error('notifications.cron_failed', {
      cron: 'generateHourlyNotifications',
      error: String(error),
    })
    return 0
  })

  return NextResponse.json({ ok: true, created })
}

export const GET = withRequestContext(postHandler)
export const POST = withRequestContext(postHandler)
