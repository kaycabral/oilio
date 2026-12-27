import { versionRoute } from '@cbrl/next/server'

export const GET = versionRoute(process.env.NEXT_PUBLIC_APP_VERSION)
