import { loadPos } from '@/features/pos/adapters/load-pos'
import { PosScreen } from '@/features/pos/ui/PosScreen'
import { isFeatureEnabled } from '@/shared/flags'
import { requireCan } from '@/shared/org/membership'
import { toRoute } from '@/shared/routes'
import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { connection } from 'next/server'

export const metadata: Metadata = { title: 'Caixa' }

export default async function PosPage() {
  await connection()
  if (!isFeatureEnabled('pos')) notFound()
  const access = await requireCan('canCharge')
  if (!access.ok) redirect(toRoute('/orders?status=open'))
  const data = await loadPos(access.ctx)
  if (!data) redirect(toRoute('/orders?status=open'))
  return <PosScreen {...data} />
}
