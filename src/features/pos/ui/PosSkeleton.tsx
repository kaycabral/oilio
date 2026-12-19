import { Skeleton } from '@cbrl/design'

/** @remarks Mirrors `PosScreen` on an empty sale: header, scan field and the payment aside (total, the four method cards, finish and cancel). */
export function PosSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Carregando o caixa"
      className="grid h-dvh grid-cols-1 grid-rows-[minmax(0,1fr)_auto] lg:grid-cols-[minmax(0,1fr)_26rem] lg:grid-rows-1"
    >
      <div className="flex min-h-0 flex-col">
        <div className="border-border-subtle flex h-14 shrink-0 items-center justify-between gap-3 border-b px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-2">
            <Skeleton className="-ml-2 size-8 md:hidden" />
            <Skeleton className="h-4 w-12 md:hidden" />
            <Skeleton className="h-6.5 w-17 max-md:hidden" />
          </div>
          <div className="flex min-w-0 items-center gap-1">
            <Skeleton className="mr-2 hidden h-3.5 w-28 sm:block" />
            <Skeleton className="size-8" />
          </div>
        </div>
        <div className="shrink-0 px-4 pt-4 pb-2 sm:px-6">
          <Skeleton className="h-16 w-full rounded-2xl" />
        </div>
      </div>
      <div className="border-border-subtle bg-card flex flex-col gap-4 border-t p-4 sm:px-6 lg:gap-5 lg:border-t-0 lg:border-l lg:py-6">
        <div>
          <div className="flex h-5 items-center">
            <Skeleton className="h-3.5 w-10" />
          </div>
          <div className="flex h-11.25 items-center lg:h-18.75">
            <Skeleton className="h-9 w-32 lg:h-14 lg:w-48" />
          </div>
        </div>
        <div className="flex flex-col gap-2">
          <div className="flex h-5 items-center">
            <Skeleton className="h-3.5 w-32" />
          </div>
          <div className="grid grid-cols-2 gap-2">
            {[0, 1, 2, 3].map((tile) => (
              <Skeleton key={tile} className="h-12 rounded-xl lg:h-17.25" />
            ))}
          </div>
        </div>
        <div className="mt-auto flex flex-col gap-2">
          <Skeleton className="h-14 w-full rounded-xl" />
          <div className="flex h-8 items-center justify-center">
            <Skeleton className="h-3.5 w-24" />
          </div>
        </div>
      </div>
    </div>
  )
}
