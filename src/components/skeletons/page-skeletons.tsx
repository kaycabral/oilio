import { Card, CardContent, Main, Skeleton } from '@cbrl/design'

export function PageHeaderSkeleton({
  titleWidth = 'w-40',
  withAction = true,
}: {
  titleWidth?: string
  withAction?: boolean
}) {
  return (
    <div
      className={`mb-6 flex items-center justify-between gap-4 max-md:justify-end${withAction ? '' : 'max-md:hidden'}`}
    >
      <Skeleton className={`h-8 ${titleWidth} max-md:hidden`} />
      {withAction ? <Skeleton className="h-9 w-32 rounded-md" /> : null}
    </div>
  )
}

export function ToolbarSkeleton() {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <Skeleton className="h-9 w-full max-w-xs rounded-md" />
      <Skeleton className="h-9 w-24 rounded-md" />
      <Skeleton className="h-9 w-24 rounded-md" />
    </div>
  )
}

export function ListRowsSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <Card className="overflow-hidden p-0 shadow-none">
      <ul className="divide-y">
        {Array.from({ length: rows }).map((_, i) => (
          <li key={i} className="flex items-center gap-3 p-4">
            <Skeleton className="size-9 shrink-0 rounded-full" />
            <div className="flex-1 space-y-1.5">
              <Skeleton className="h-4 w-48 max-w-full" />
              <Skeleton className="h-3 w-32" />
            </div>
            <Skeleton className="h-5 w-16 rounded-full" />
          </li>
        ))}
      </ul>
    </Card>
  )
}

export function MetricCardSkeleton() {
  return (
    <Card className="shadow-none">
      <CardContent className="p-5">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="mt-2 h-8 w-20" />
        <Skeleton className="mt-3 h-3 w-16" />
      </CardContent>
    </Card>
  )
}

export function ListPageSkeleton({ titleWidth }: { titleWidth?: string }) {
  return (
    <Main width="default" aria-busy="true">
      <PageHeaderSkeleton titleWidth={titleWidth} />
      <ToolbarSkeleton />
      <ListRowsSkeleton />
    </Main>
  )
}
