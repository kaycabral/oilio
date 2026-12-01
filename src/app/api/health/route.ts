import { must } from '@/shared/db/query'
import { serviceDb } from '@/shared/db/service'
import { logger, withRequestContext } from '@cbrl/log'
import { healthRoute } from '@cbrl/next/server'

const handler = healthRoute({
  ping: async () => {
    must(await serviceDb().from('orgs').select('org_id').limit(1))
  },
  onError: (err) => {
    logger.warn('health ping failed', { scope: 'health', err })
  },
})

export const GET = withRequestContext(handler)
