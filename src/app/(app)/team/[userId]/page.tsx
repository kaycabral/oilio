import { Breadcrumbs } from '@/components/breadcrumbs'
import { BlocksSection } from '@/features/agenda/ui/BlocksSection'
import { settingsUrl } from '@/features/settings/core/settings-sections'
import { loadMemberDetailPage } from '@/features/team/adapters/load-member-detail'
import { toRoute } from '@/shared/routes'
import { Main, Typography } from '@cbrl/design'
import { redirect } from 'next/navigation'
import { connection } from 'next/server'

export default async function MemberBlocksPage({
  params,
}: {
  params: Promise<{ userId: string }>
}) {
  await connection()
  const { userId } = await params
  const {
    displayName,
    isMemberOperator,
    isReadOnly,
    memberOperationEdit,
    memberOperationBlocks,
    memberOperationUnits,
    orgTimezone,
  } = await loadMemberDetailPage(userId)

  if (!isMemberOperator || !memberOperationEdit) redirect(toRoute(settingsUrl('team')))

  return (
    <Main width="narrow">
      <Breadcrumbs
        crumbs={[
          { label: 'Equipe', href: toRoute(settingsUrl('team')) },
          { label: displayName, href: null },
        ]}
      />
      <Typography variant="pageTitle">Folgas e bloqueios</Typography>
      <BlocksSection
        owner={{
          scope: 'member_operator',
          memberOperationId: memberOperationEdit.memberOperation.id,
          units: memberOperationUnits,
        }}
        blocks={memberOperationBlocks}
        orgTimezone={orgTimezone}
        canManage={!isReadOnly}
        title={displayName}
        description="Ausências recorrentes (folga) ou pontuais. Bloqueiam só a coluna deste profissional na agenda."
      />
    </Main>
  )
}
