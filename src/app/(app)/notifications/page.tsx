import { loadNotificationsPage } from '@/features/notifications/adapters/load-notifications'
import { NotificationsList } from '@/features/notifications/ui/NotificationsList'
import { isFeatureEnabled } from '@/shared/flags'
import { Main, PageHeader } from '@cbrl/design'
import { notFound } from 'next/navigation'
import { connection } from 'next/server'

export default async function NotificationsPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; page?: string }>
}) {
  await connection()
  if (!isFeatureEnabled('notifications')) notFound()

  const params = await searchParams
  const { notifications, activeType } = await loadNotificationsPage(params)

  return (
    <Main width="default">
      <div className="space-y-6">
        <PageHeader title="Notificações" />
        <NotificationsList notifications={notifications} activeType={activeType} />
      </div>
    </Main>
  )
}
