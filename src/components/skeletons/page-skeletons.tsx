'use client'

import { PosSkeleton } from '@/features/pos/ui/PosSkeleton'
import {
  AppBarActions,
  Card,
  CardContent,
  ListSkeleton,
  Main,
  PageToolbar,
  Skeleton,
  cn,
} from '@cbrl/design'

type HeaderShape = {
  title: string
  search?: boolean
  filter?: boolean
  tools?: number
  primary?: string
  tabs?: readonly string[]
  appBar?: number
}

const TITLE_CLASS = 'text-xl font-semibold tracking-tight md:text-2xl'

/** @remarks The phone's create pill (`FloatingAction`): same box and label width, the text kept invisible. */
export function FabShape({ label }: { label: string }) {
  return (
    <div
      aria-hidden="true"
      className="bg-muted fixed right-4 bottom-[calc(env(safe-area-inset-bottom,0px)+1rem)] z-40 inline-flex h-11 animate-pulse items-center gap-2 rounded-full px-4 text-base font-medium md:hidden"
    >
      <span className="size-5 shrink-0" />
      <span className="invisible">{label}</span>
    </div>
  )
}

/** @remarks The round buttons the page puts in the phone app bar (search, filter), in one pill. */
export function AppBarShape({ count }: { count: number }) {
  if (count === 0) return null
  return (
    <AppBarActions>
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} className="size-[2.625rem] rounded-full" />
      ))}
    </AppBarActions>
  )
}

/** @remarks Mirrors `PageHeader`: the real title, then the toolbar row (tabs, search, filter, tools, create) 16px below, or inline when the page has a lone action; on mobile search and filter move to the app bar and the create action floats. */
export function PageHeaderShape({
  title,
  search = false,
  filter = false,
  tools = 0,
  primary,
  tabs,
  appBar,
}: HeaderShape) {
  const hasTabs = tabs !== undefined && tabs.length > 0
  const hasToolbar = hasTabs || search || filter
  const desktopTools = Number(search) + Number(filter) + tools
  return (
    <div
      data-slot="page-header-skeleton"
      className="flex flex-wrap items-center justify-between gap-2 max-md:contents"
    >
      <AppBarShape count={appBar ?? Number(search) + Number(filter)} />
      {primary ? <FabShape label={primary} /> : null}
      <div className="min-w-0 flex-1 max-md:sr-only">
        <h1 className={TITLE_CLASS}>{title}</h1>
      </div>
      {hasToolbar || desktopTools > 0 || primary ? (
        <PageToolbar
          start={
            hasTabs ? (
              <div className="flex h-9 items-center gap-4">
                {tabs.map((width) => (
                  <Skeleton key={width} className={cn('h-4', width)} />
                ))}
              </div>
            ) : undefined
          }
          className={cn(
            hasToolbar ? 'md:mt-4 md:basis-full' : 'shrink-0',
            !hasTabs && 'max-md:hidden',
          )}
        >
          <div className="flex items-center gap-1 max-md:hidden">
            {Array.from({ length: desktopTools }, (_, i) => (
              <Skeleton key={i} className="size-8" />
            ))}
            {primary ? <Skeleton className="h-8 w-24" /> : null}
          </div>
        </PageToolbar>
      ) : null}
    </div>
  )
}

export function ListPageSkeleton({
  rows = 6,
  leading = true,
  ...header
}: HeaderShape & { rows?: number; leading?: boolean | 'avatar' }) {
  return (
    <Main width="default" aria-busy="true">
      <div className="flex flex-col gap-4 max-md:flex-1">
        <PageHeaderShape {...header} />
        <ListSkeleton rows={rows} leading={leading} />
      </div>
    </Main>
  )
}

export function PageSkeleton({ title }: { title?: string }) {
  return (
    <Main width="default" aria-busy="true">
      {title ? (
        <PageHeaderShape title={title} />
      ) : (
        <div className="flex h-8 items-center max-md:hidden">
          <Skeleton className="h-6 w-32" />
        </div>
      )}
      <Skeleton className="h-40 w-full" />
    </Main>
  )
}

function StatCardSkeleton({ withTrend }: { withTrend: boolean }) {
  return (
    <Card className="gap-1 p-4">
      <div className="flex h-5 items-center">
        <Skeleton className="h-3.5 w-24" />
      </div>
      <div className="flex h-8 items-center">
        <Skeleton className="h-6 w-28" />
      </div>
      <div className={cn('flex items-center', withTrend ? 'h-5' : 'h-4')}>
        <Skeleton className="h-3 w-20" />
      </div>
    </Card>
  )
}

function PanelCardSkeleton({ body }: { body: React.ReactNode }) {
  return (
    <Card>
      <CardContent className="space-y-3 pt-6">
        <div className="space-y-2">
          <Skeleton className="h-3.5 w-28" />
          <Skeleton className="h-5 w-52 max-w-full" />
        </div>
        {body}
      </CardContent>
    </Card>
  )
}

export function DashboardSkeleton() {
  return (
    <Main width="default" aria-busy="true">
      <div className="flex flex-col gap-4">
        <PageHeaderShape title="Painel" tools={1} appBar={1} />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <StatCardSkeleton key={i} withTrend={i >= 3} />
          ))}
        </div>
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <PanelCardSkeleton body={<Skeleton className="h-69 w-full" />} />
          </div>
          <PanelCardSkeleton
            body={
              <div className="space-y-3 pt-1">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-5/6" />
                <Skeleton className="h-4 w-2/3" />
              </div>
            }
          />
        </div>
      </div>
    </Main>
  )
}

const AGENDA_SKELETON_COLUMNS = 3

export function AgendaSkeleton() {
  return (
    <Main width="default" aria-busy="true">
      <div className="flex flex-col gap-4 max-md:flex-1">
        <FabShape label="Novo agendamento" />
        <div className="flex flex-wrap items-center justify-between gap-2 max-md:contents">
          <div className="min-w-0 flex-1 max-md:sr-only">
            <h1 className={TITLE_CLASS}>Agenda</h1>
          </div>
          <div className="flex shrink-0 items-center gap-1 max-md:contents">
            <div className="flex flex-wrap items-center gap-2">
              <Skeleton className="h-8 w-37.5" />
              <Skeleton className="h-8 w-9" />
              <Skeleton className="h-8 w-13" />
              <Skeleton className="h-8 w-9" />
              <Skeleton className="size-8" />
            </div>
            <Skeleton className="h-8 w-38 max-md:hidden" />
          </div>
        </div>
        <div className="flex h-7 items-center">
          <Skeleton className="h-3.5 w-60 max-w-full" />
        </div>
        <div className="border-border h-[calc(100dvh-13rem)] overflow-hidden rounded-md border md:h-[calc(100dvh-15rem)]">
          <div
            className="grid h-full"
            style={{
              gridTemplateColumns: `3.5rem repeat(${AGENDA_SKELETON_COLUMNS}, minmax(clamp(8.5rem, 40vw, 10rem), 1fr))`,
              gridTemplateRows: 'auto 1fr',
            }}
          >
            <div className="border-border bg-muted border-r border-b" />
            {Array.from({ length: AGENDA_SKELETON_COLUMNS }, (_, i) => (
              <div
                key={i}
                className="border-border bg-muted flex items-center border-r border-b px-3 py-2 last:border-r-0"
              >
                <Skeleton className="bg-background/60 h-5 w-24" />
              </div>
            ))}
            <div className="border-border flex flex-col items-end gap-[3.25rem] border-r pt-14 pr-2">
              {Array.from({ length: 8 }, (_, i) => (
                <Skeleton key={i} className="h-3 w-8" />
              ))}
            </div>
            {Array.from({ length: AGENDA_SKELETON_COLUMNS }, (_, i) => (
              <div key={i} className="border-border border-r p-1 last:border-r-0">
                <Skeleton className={cn('w-full', i === 1 ? 'mt-16 h-16' : 'mt-40 h-8')} />
              </div>
            ))}
          </div>
        </div>
      </div>
    </Main>
  )
}

/** @remarks A narrow detail page (plan, subscription): breadcrumb, title and the body card. */
export function DetailPageSkeleton({ title }: { title?: string }) {
  return (
    <Main width="narrow" aria-busy="true">
      <div className="flex h-5 items-center">
        <Skeleton className="h-3.5 w-40" />
      </div>
      {title ? (
        <PageHeaderShape title={title} />
      ) : (
        <div className="flex h-8 items-center">
          <Skeleton className="h-6 w-48" />
        </div>
      )}
      <Skeleton className="h-64 w-full" />
    </Main>
  )
}

function FieldShape() {
  return (
    <div className="flex flex-col gap-2">
      <Skeleton className="h-3.5 w-24" />
      <Skeleton className="h-8 w-full" />
    </div>
  )
}

export function CatalogScanSkeleton() {
  return (
    <Main width="narrow" aria-busy="true">
      <PageHeaderShape title="Escanear produtos" />
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-4">
          <FieldShape />
          <div className="grid grid-cols-2 gap-4">
            <FieldShape />
            <FieldShape />
          </div>
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <Skeleton className="size-4" />
              <Skeleton className="h-3.5 w-48" />
            </div>
            <Skeleton className="h-8 w-20" />
          </div>
        </div>
        <div className="flex h-5 items-center">
          <Skeleton className="h-3.5 w-full max-w-md" />
        </div>
      </div>
    </Main>
  )
}

const CATALOG_TABS = ['w-8', 'w-18'] as const

/** @remarks The page-shaped skeleton for an app route, shared by the route's `loading.tsx` and the org/unit switch. */
export function RouteSkeleton({ pathname }: { pathname: string }) {
  const [, section = '', child] = pathname.split('/')
  switch (section) {
    case 'dashboard':
      return <DashboardSkeleton />
    case 'agenda':
      return <AgendaSkeleton />
    case 'customers':
      return <ListPageSkeleton title="Clientes" search primary="Novo cliente" leading="avatar" />
    case 'orders':
      return <ListPageSkeleton title="Vendas" search filter primary="Nova venda" />
    case 'catalog':
      return child === 'scan' ? (
        <CatalogScanSkeleton />
      ) : (
        <ListPageSkeleton title="Catálogo" tabs={CATALOG_TABS} search filter tools={1} appBar={3} />
      )
    case 'subscriptions':
      if (child) return <DetailPageSkeleton />
      return <ListPageSkeleton title="Assinaturas" search filter primary="Nova assinatura" />
    case 'plans':
      return <ListPageSkeleton title="Planos de assinatura" search filter primary="Novo plano" />
    case 'pos':
      return <PosSkeleton />
    case 'reports':
      return <PageSkeleton title="Relatórios" />
    default:
      return <PageSkeleton />
  }
}
