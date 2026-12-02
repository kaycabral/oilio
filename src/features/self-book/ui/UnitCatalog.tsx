import type { Org, PublicCatalogItem, Unit } from '@/domain'
import { formatBRLFromCents } from '@cbrl/br/money'
import { Button, Typography } from '@cbrl/design'
import Image from 'next/image'
import Link from 'next/link'
import type { ReactNode } from 'react'
import { PublicServiceList } from './PublicServiceList'

const EMPTY_COVERED: ReadonlySet<string> = new Set()

export function UnitCatalog({
  org,
  unit,
  slug,
  catalogServiceItems,
  memberOperation,
  showUnitHeader,
  isLoggedIn,
  coverageBanner,
  coveredItemIds,
}: {
  org: Pick<Org, 'name' | 'branding'>
  unit: Pick<Unit, 'name' | 'slug' | 'address'>
  slug: string
  catalogServiceItems: PublicCatalogItem[]
  memberOperation: { id: string; name: string } | null
  showUnitHeader: boolean
  isLoggedIn: boolean
  coverageBanner?: ReactNode
  coveredItemIds?: ReadonlySet<string>
}) {
  const { branding } = org
  const hasBanner = branding.bannerUrl !== null
  const covered = coveredItemIds ?? EMPTY_COVERED
  const sortedServiceItems =
    covered.size === 0
      ? catalogServiceItems
      : [
          ...catalogServiceItems.filter((s) => covered.has(s.id)),
          ...catalogServiceItems.filter((s) => !covered.has(s.id)),
        ]

  return (
    <main className="mx-auto max-w-3xl pb-12">
      <section className="space-y-4">
        {hasBanner ? (
          <div className="bg-muted relative aspect-[16/6] w-full overflow-hidden">
            <Image
              src={branding.bannerUrl!}
              alt={`Banner de ${org.name}`}
              fill
              priority
              className="object-cover"
              sizes="(max-width: 768px) 100vw, 768px"
              unoptimized
            />
          </div>
        ) : null}

        <header className="flex items-start gap-4 px-4 pt-4">
          {branding.logoUrl ? (
            <div className="bg-background border-background relative -mt-12 h-24 w-24 shrink-0 overflow-hidden rounded-full border-4 shadow">
              <Image
                src={branding.logoUrl}
                alt={`Logo de ${org.name}`}
                fill
                className="object-cover"
                sizes="96px"
                unoptimized
              />
            </div>
          ) : null}
          <div className="flex-1 space-y-1 pt-2">
            <Typography variant="pageTitle">{org.name}</Typography>
            {branding.description ? (
              <p className="text-muted-foreground text-sm">{branding.description}</p>
            ) : null}
          </div>
        </header>
      </section>

      {showUnitHeader ? (
        <section className="flex items-baseline justify-between gap-3 px-4 pt-6">
          <div>
            <h2 className="text-base font-semibold">{unit.name}</h2>
            {unit.address ? (
              <p className="text-muted-foreground text-xs">
                {[unit.address.street, unit.address.neighborhood, unit.address.city]
                  .filter(Boolean)
                  .join(', ')}
              </p>
            ) : null}
          </div>
          <Link className="text-xs underline-offset-2 hover:underline" href={`/${slug}`}>
            Trocar unidade
          </Link>
        </section>
      ) : null}

      {coverageBanner ? <div className="px-4 pt-4">{coverageBanner}</div> : null}

      <section className="space-y-4 px-4 pt-8">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h2 className="text-lg font-semibold">Serviços</h2>
          {isLoggedIn ? null : (
            <div className="flex items-center gap-2">
              <Button asChild variant="outline">
                <Link href={`/signup?from=${encodeURIComponent(slug)}`}>Cadastrar-se</Link>
              </Button>
            </div>
          )}
        </div>
        {catalogServiceItems.length > 0 ? (
          <p className="text-muted-foreground text-xs">
            Toque em um serviço para ver os horários disponíveis e agendar.
          </p>
        ) : null}

        {memberOperation ? (
          <div className="bg-muted/40 flex items-center justify-between gap-2 rounded-md px-3 py-2 text-xs">
            <span>
              Filtrado por profissional: <strong>{memberOperation.name}</strong>
            </span>
            <Link
              className="underline-offset-2 hover:underline"
              href={`/${slug}/${unit.slug}`}
              aria-label="Limpar filtro de profissional"
            >
              Limpar filtro
            </Link>
          </div>
        ) : null}

        {catalogServiceItems.length === 0 ? (
          <p className="text-muted-foreground rounded-md border border-dashed p-6 text-center text-sm">
            {memberOperation
              ? `${memberOperation.name} ainda não executa nenhum serviço público nesta unidade.`
              : 'Nenhum serviço público publicado ainda.'}
          </p>
        ) : (
          <PublicServiceList
            rows={sortedServiceItems.map((s) => ({
              id: s.id,
              name: s.name,
              href:
                `/${slug}/${unit.slug}/availability?service=${encodeURIComponent(s.id)}` +
                (memberOperation
                  ? `&memberOperation=${encodeURIComponent(memberOperation.id)}`
                  : ''),
              detail: [
                s.durationMinutes !== null ? formatDuration(s.durationMinutes) : null,
                s.categoryName,
              ]
                .filter(Boolean)
                .join(' · '),
              price: formatPrice(s.priceCents),
              covered: covered.has(s.id),
            }))}
          />
        )}
      </section>

      <footer className="text-muted-foreground px-4 pt-12 text-center text-xs">
        Powered by Oilio
      </footer>
    </main>
  )
}

function formatPrice(cents: number | null): string {
  if (cents === null) return 'Sob consulta'
  return formatBRLFromCents(cents)
}

function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`
  const h = Math.floor(minutes / 60)
  const m = minutes % 60
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, '0')}`
}
