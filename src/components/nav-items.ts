import type { ShellDialog } from '@/components/shell-create-host'
import type { Membership } from '@/domain'
import { hasCapability as tierHasCapability, type Capability } from '@/domain/billing/capabilities'
import { type Tier } from '@/domain/billing/tiers'
import { isFeatureEnabled, type FeatureFlag } from '@/shared/flags'
import type { NavItem, NavSection } from '@cbrl/design'
import {
  BarChart3,
  CalendarDays,
  CalendarPlus,
  CreditCard,
  FileText,
  LayoutDashboard,
  Lock,
  Package,
  PackageOpen,
  PackagePlus,
  Receipt,
  Repeat,
  ScanBarcode,
  Tag,
  Target,
  UserPlus,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react'

type NavCapability =
  | 'canViewFinancials'
  | 'canManageCustomers'
  | 'canManageCatalog'
  | 'canManagePlans'
  | 'canManageSubscriptions'

type NavOrgSignal = 'usesAgenda' | 'inboundNfe'
export type NavOrgSignals = { usesAgenda: boolean; inboundNfe?: boolean }

type GatedNavItem = NavItem & {
  requires?: NavCapability
  requiresOrg?: NavOrgSignal
  requiresTier?: Capability
  requiresFlag?: FeatureFlag
}
type GatedNavSection = Omit<NavSection, 'items'> & { items: readonly GatedNavItem[] }

const ALL_NAV_SECTIONS: readonly GatedNavSection[] = [
  {
    label: '',
    items: [
      {
        href: '/dashboard',
        label: 'Painel',
        icon: LayoutDashboard,
        match: 'prefix',
        requires: 'canViewFinancials',
      },
    ],
  },
  {
    label: 'Operação',
    items: [
      {
        href: '/agenda',
        label: 'Agenda',
        icon: CalendarDays,
        match: 'prefix',
        requiresOrg: 'usesAgenda',
      },
      { href: '/orders?status=open', label: 'Vendas', icon: Receipt, match: 'prefix' },
      {
        href: '/subscriptions?status=open',
        label: 'Assinaturas',
        icon: CreditCard,
        match: 'prefix',
        requiresOrg: 'usesAgenda',
        requires: 'canManageSubscriptions',
        requiresTier: 'plans.recurring',
      },
      {
        href: '/reports',
        label: 'Relatórios',
        icon: BarChart3,
        match: 'prefix',
        requires: 'canViewFinancials',
        requiresTier: 'reports.sales',
      },
      {
        href: '/copilot',
        label: 'Copiloto',
        icon: Target,
        match: 'prefix',
        requires: 'canViewFinancials',
        requiresTier: 'copilot.profit_goal',
        requiresFlag: 'copilot',
      },
      {
        href: '/finance',
        label: 'Financeiro',
        icon: Wallet,
        match: 'prefix',
        requires: 'canViewFinancials',
        requiresFlag: 'finance',
      },
    ],
  },
  {
    label: 'Cadastros',
    items: [
      {
        href: '/customers',
        label: 'Clientes',
        icon: Users,
        match: 'prefix',
        requires: 'canManageCustomers',
      },
      {
        href: '/catalog',
        label: 'Catálogo',
        icon: PackageOpen,
        match: 'prefix',
        requires: 'canManageCatalog',
      },
      {
        href: '/plans',
        label: 'Planos',
        icon: Repeat,
        match: 'prefix',
        requiresOrg: 'usesAgenda',
        requires: 'canManagePlans',
        requiresTier: 'plans.recurring',
      },
    ],
  },
]

function hasCapability(membership: Membership, capability: NavCapability): boolean {
  switch (capability) {
    case 'canViewFinancials':
    case 'canManageCustomers':
    case 'canManageCatalog':
    case 'canManagePlans':
    case 'canManageSubscriptions':
      return membership.permissions[capability]
  }
}

function canSeeItem(membership: Membership, signals: NavOrgSignals, item: GatedNavItem): boolean {
  if (item.requiresOrg === 'usesAgenda' && !signals.usesAgenda) return false
  if (item.requiresOrg === 'inboundNfe' && signals.inboundNfe !== true) return false
  if (item.requiresFlag !== undefined && !isFeatureEnabled(item.requiresFlag)) return false
  return item.requires === undefined || hasCapability(membership, item.requires)
}

export function getNavSections(
  membership: Membership,
  signals: NavOrgSignals,
  tier: Tier,
): NavSection[] {
  return ALL_NAV_SECTIONS.flatMap((section) => {
    const items = section.items
      .filter((item) => canSeeItem(membership, signals, item))
      .map(({ requires: _requires, requiresTier, requiresFlag: _requiresFlag, ...item }) =>
        requiresTier !== undefined && !tierHasCapability(tier, requiresTier)
          ? { ...item, trailingIcon: Lock }
          : item,
      )
    if (items.length === 0) return []
    return [{ label: section.label, items }]
  })
}

export type SearchShortcut = NavItem & { keywords: string }

const ALL_SEARCH_SHORTCUTS: readonly (GatedNavItem & { keywords: string })[] = [
  {
    href: '/catalog/scan',
    label: 'Escanear produtos',
    icon: ScanBarcode,
    match: 'exact',
    keywords:
      'bipar bipe escanear leitor scanner codigo de barras cadastrar contar estoque inventario',
    requires: 'canManageCatalog',
  },
  {
    href: '/catalog/purchases',
    label: 'Notas de compra',
    icon: FileText,
    match: 'exact',
    keywords: 'nf-e nfe compra fornecedor entrada xml sefaz manifestacao ciencia estoque',
    requires: 'canManageCatalog',
    requiresOrg: 'inboundNfe',
  },
  {
    href: '/catalog?new=product',
    label: 'Novo produto',
    icon: PackagePlus,
    match: 'exact',
    keywords: 'cadastrar criar adicionar item catalogo',
    requires: 'canManageCatalog',
  },
  {
    href: '/catalog?new=service',
    label: 'Novo serviço',
    icon: PackagePlus,
    match: 'exact',
    keywords: 'cadastrar criar adicionar item catalogo',
    requires: 'canManageCatalog',
  },
  {
    href: '/catalog?status=unpriced',
    label: 'Itens sem preço',
    icon: PackageOpen,
    match: 'exact',
    keywords: 'catalogo precificar preco produtos',
    requires: 'canManageCatalog',
  },
  {
    href: '/catalog?status=unnamed',
    label: 'Itens sem nome',
    icon: PackageOpen,
    match: 'exact',
    keywords: 'catalogo bipados aguardando nome produtos',
    requires: 'canManageCatalog',
  },
  {
    href: '/catalog?status=inactive',
    label: 'Itens inativos',
    icon: PackageOpen,
    match: 'exact',
    keywords: 'catalogo desativados produtos servicos',
    requires: 'canManageCatalog',
  },
]

/** @remarks Actions the global search offers next to the pages, gated like the navigation. */
export function getSearchShortcuts(
  membership: Membership,
  signals: NavOrgSignals,
  tier: Tier,
): SearchShortcut[] {
  return ALL_SEARCH_SHORTCUTS.filter(
    (item) =>
      canSeeItem(membership, signals, item) &&
      (item.requiresTier === undefined || tierHasCapability(tier, item.requiresTier)),
  ).map(({ requires: _r, requiresTier: _t, requiresFlag: _f, requiresOrg: _o, ...item }) => item)
}

export type NavRowAction = { label: string; icon: LucideIcon; requiresOrg?: NavOrgSignal } & (
  { href: string } | { dialog: ShellDialog }
)
export type NavRowExtra = { shortcut?: string; actions: NavRowAction[]; actionsLabel: string }

const NAV_ROW_EXTRAS: Record<string, Omit<NavRowExtra, 'actionsLabel'>> = {
  '/agenda': {
    actions: [{ dialog: 'appointment', label: 'Novo agendamento', icon: CalendarPlus }],
  },
  '/orders?status=open': {
    actions: [{ dialog: 'order', label: 'Nova venda', icon: Receipt }],
  },
  '/subscriptions?status=open': {
    actions: [{ dialog: 'subscription', label: 'Nova assinatura', icon: CreditCard }],
  },
  '/plans': {
    actions: [{ dialog: 'plan', label: 'Novo plano', icon: Repeat }],
  },
  '/customers': {
    actions: [{ dialog: 'customer', label: 'Novo cliente', icon: UserPlus }],
  },
  '/catalog': {
    actions: [
      { dialog: 'catalog-item', label: 'Item', icon: Package },
      { dialog: 'category', label: 'Categoria', icon: Tag },
      { href: '/catalog/scan', label: 'Escanear produtos', icon: ScanBarcode },
      {
        href: '/catalog/purchases',
        label: 'Notas de compra',
        icon: FileText,
        requiresOrg: 'inboundNfe',
      },
    ],
  },
}

export function navRowExtra(
  item: NavItem,
  signals: NavOrgSignals = { usesAgenda: false },
): NavRowExtra | undefined {
  const found = NAV_ROW_EXTRAS[item.href]
  if (!found) return undefined
  const actions = found.actions.filter(
    (action) => action.requiresOrg !== 'inboundNfe' || signals.inboundNfe === true,
  )
  return { ...found, actions, actionsLabel: `Novo em ${item.label}` }
}
