import { PageHeaderSkeleton } from '@/components/skeletons/page-skeletons'
import { Card, Main, Skeleton } from '@cbrl/design'

export default function AgendaLoading() {
  return (
    <Main width="default" aria-busy="true">
      <PageHeaderSkeleton titleWidth="w-32" />
      <div className="mb-4 flex items-center gap-2">
        <Skeleton className="size-9 rounded-md" />
        <Skeleton className="h-9 w-44 rounded-md" />
        <Skeleton className="size-9 rounded-md" />
      </div>
      <Card className="overflow-hidden p-0 shadow-none">
        <ul className="divide-y">
          {Array.from({ length: 8 }).map((_, i) => (
            <li key={i} className="flex items-start gap-4 p-4">
              <Skeleton className="h-4 w-12 shrink-0" />
              <Skeleton className={`h-12 rounded-md ${i % 3 === 0 ? 'w-full' : 'w-2/3'}`} />
            </li>
          ))}
        </ul>
      </Card>
    </Main>
  )
}
