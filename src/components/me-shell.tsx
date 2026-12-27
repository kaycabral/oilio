'use client'

import { UserMenu } from '@/components/user-menu'
import {
  ME_SETTINGS_PREFIX,
  MeSettingsModal,
  type MeSettingsUser,
} from '@/features/me/ui/MeSettingsModal'
import { toRoute } from '@/shared/routes'
import {
  Avatar,
  AvatarFallback,
  AvatarImage,
  AppShell as BaseAppShell,
  initials,
  NewVersionNotice,
  openHashSection,
  SidebarMenuButton,
} from '@cbrl/design'
import { ChevronsUpDown } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { ME_NAV_SECTIONS } from './me-nav-items'

const SETTINGS = { hash: `#${ME_SETTINGS_PREFIX}/account`, label: 'Configurações' }

export function MeShell({ user, children }: { user: MeSettingsUser; children: React.ReactNode }) {
  const pathname = usePathname()

  return (
    <BaseAppShell
      sections={ME_NAV_SECTIONS}
      pathname={pathname}
      renderNavLink={(item, { onNavigate, children: content }) => (
        <Link href={toRoute(item.href)} onClick={onNavigate}>
          {content}
        </Link>
      )}
      footer={
        <UserMenu
          name={user.name}
          secondary={user.email}
          avatarUrl={user.avatarUrl}
          settings={SETTINGS}
          align="start"
          trigger={
            <SidebarMenuButton size="lg" aria-label="Conta">
              <Avatar aria-hidden>
                {user.avatarUrl ? <AvatarImage src={user.avatarUrl} alt="" /> : null}
                <AvatarFallback>{initials(user.name, user.email)}</AvatarFallback>
              </Avatar>
              <div className="flex min-w-0 flex-1 flex-col text-left">
                <span className="text-ui truncate font-medium">{user.name ?? user.email}</span>
                <span className="text-muted-foreground truncate text-xs">{user.email}</span>
              </div>
              <ChevronsUpDown aria-hidden="true" className="text-muted-foreground ml-auto" />
            </SidebarMenuButton>
          }
        />
      }
      mobileAccount={{
        name: user.name,
        secondary: user.email,
        avatarUrl: user.avatarUrl,
        label: 'Configurações',
        onOpen: () => openHashSection(ME_SETTINGS_PREFIX, 'account'),
      }}
    >
      {children}
      <MeSettingsModal user={user} />
      <NewVersionNotice
        version={process.env.NEXT_PUBLIC_APP_VERSION}
        title="Nova versão do Oilio disponível"
      />
    </BaseAppShell>
  )
}
