import { Card, CardContent, ListSkeleton, Main, PageHeaderSkeleton, Skeleton } from '@cbrl/design'

export function ToolbarSkeleton() {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2">
      <Skeleton className="h-9 w-full max-w-xs rounded-md" />
      <Skeleton className="h-9 w-24 rounded-md" />
      <Skeleton className="h-9 w-24 rounded-md" />
    </div>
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
      <div className="space-y-4">
        <PageHeaderSkeleton titleWidth={titleWidth} />
        <ToolbarSkeleton />
        <ListSkeleton />
      </div>
    </Main>
  )
}
