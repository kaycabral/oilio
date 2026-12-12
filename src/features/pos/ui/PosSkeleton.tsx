import { Skeleton } from '@cbrl/design'

export function PosSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Carregando o caixa"
      className="grid h-dvh grid-rows-[minmax(0,1fr)_auto] lg:grid-cols-[minmax(0,1fr)_26rem] lg:grid-rows-1"
    >
      <div className="flex flex-col">
        <div className="border-border-subtle flex h-14 items-center border-b px-4 sm:px-6">
          <Skeleton className="h-8 w-44 rounded-lg" />
        </div>
        <div className="flex flex-col gap-3 px-4 pt-4 sm:px-6">
          <Skeleton className="h-16 w-full rounded-2xl" />
          {[0, 1, 2].map((row) => (
            <Skeleton key={row} className="h-12 w-full rounded-lg" />
          ))}
        </div>
      </div>
      <div className="border-border-subtle bg-card flex flex-col gap-4 border-t p-4 sm:px-6 lg:border-t-0 lg:border-l lg:py-6">
        <Skeleton className="h-4 w-16" />
        <Skeleton className="h-12 w-48" />
        <div className="grid grid-cols-2 gap-2">
          {[0, 1, 2, 3].map((tile) => (
            <Skeleton key={tile} className="h-14 rounded-xl" />
          ))}
        </div>
        <Skeleton className="mt-auto h-14 w-full rounded-xl" />
      </div>
    </div>
  )
}
