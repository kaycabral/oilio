import { MetricCardSkeleton } from '@/components/skeletons/page-skeletons'
import { Card, CardContent, ListSkeleton, Main, PageHeaderSkeleton, Skeleton } from '@cbrl/design'

export default function DashboardLoading() {
  return (
    <Main width="default" aria-busy="true">
      <PageHeaderSkeleton titleWidth="w-48" className="mb-6" />
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <MetricCardSkeleton key={i} />
        ))}
      </section>
      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Card className="shadow-none">
          <CardContent className="p-5">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="mt-4 h-56 w-full" />
          </CardContent>
        </Card>
        <ListSkeleton rows={5} />
      </div>
    </Main>
  )
}
