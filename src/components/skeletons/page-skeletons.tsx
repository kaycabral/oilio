import { Card, CardContent, ListSkeleton, Main, Skeleton, cn } from '@cbrl/design'

type HeaderShape = {
  titleWidth?: string
  search?: boolean
  tools?: number
  primary?: boolean
}

/** @remarks Mirrors `PageHeader` with a toolbar: title row, then the end-aligned toolbar row 16px below; on mobile only the search pill stays in the page. */
export function PageHeaderShape({
  titleWidth = 'w-32',
  search = false,
  tools = 0,
  primary = false,
}: HeaderShape) {
  const hasToolbar = search || tools > 0 || primary
  return (
    <div
      data-slot="page-header-skeleton"
      className="flex flex-wrap items-center justify-between gap-2 max-md:contents"
    >
      <div className="flex h-8 min-w-0 flex-1 items-center max-md:hidden">
        <Skeleton className={cn('h-6', titleWidth)} />
      </div>
      {hasToolbar ? (
        <div
          className={cn(
            'flex basis-full items-center justify-end gap-1 md:mt-4',
            !search && 'max-md:hidden',
          )}
        >
          {search ? (
            <>
              <Skeleton className="size-8 max-md:hidden" />
              <Skeleton className="h-11 w-full rounded-full md:hidden" />
            </>
          ) : null}
          {Array.from({ length: tools }, (_, i) => (
            <Skeleton key={i} className="size-8 max-md:hidden" />
          ))}
          {primary ? <Skeleton className="h-8 w-24 max-md:hidden" /> : null}
        </div>
      ) : null}
    </div>
  )
}

export function ListPageSkeleton({
  rows = 6,
  leading = true,
  ...header
}: HeaderShape & { rows?: number; leading?: boolean }) {
  return (
    <Main width="default" aria-busy="true">
      <div className="flex flex-col gap-4 max-md:flex-1">
        <PageHeaderShape {...header} />
        <ListSkeleton rows={rows} leading={leading} />
      </div>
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
        <PageHeaderShape titleWidth="w-20" tools={1} />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }, (_, i) => (
            <StatCardSkeleton key={i} withTrend={i >= 3} />
          ))}
        </div>
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="lg:col-span-2">
            <PanelCardSkeleton body={<Skeleton className="h-62 w-full" />} />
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
        <div className="flex flex-wrap items-center justify-between gap-2 max-md:contents">
          <div className="flex h-8 min-w-0 flex-1 items-center max-md:hidden">
            <Skeleton className="h-6 w-24" />
          </div>
          <div className="flex basis-full flex-wrap items-center justify-end gap-2 max-md:justify-start md:mt-4">
            <Skeleton className="h-8 w-37" />
            <Skeleton className="h-8 w-9" />
            <Skeleton className="h-8 w-13" />
            <Skeleton className="h-8 w-9" />
            <Skeleton className="size-8" />
            <Skeleton className="h-8 w-37 max-md:hidden" />
          </div>
        </div>
        <div className="flex h-5 items-center">
          <Skeleton className="h-3.5 w-64 max-w-full" />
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

/** @remarks The page-shaped skeleton for an app route, shared by the route's `loading.tsx` and the org/unit switch. */
export function RouteSkeleton({ pathname }: { pathname: string }) {
  const section = pathname.split('/')[1] ?? ''
  switch (section) {
    case 'dashboard':
      return <DashboardSkeleton />
    case 'agenda':
      return <AgendaSkeleton />
    case 'customers':
      return <ListPageSkeleton titleWidth="w-24" search primary />
    case 'orders':
      return <ListPageSkeleton titleWidth="w-20" search tools={1} primary />
    case 'catalog':
      return <ListPageSkeleton titleWidth="w-24" search tools={1} primary />
    case 'subscriptions':
      return <ListPageSkeleton titleWidth="w-32" search primary />
    case 'plans':
      return <ListPageSkeleton titleWidth="w-20" search tools={1} primary />
    default:
      return <ListPageSkeleton titleWidth="w-32" />
  }
}
