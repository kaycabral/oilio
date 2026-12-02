import { type Org, type Unit } from '@/domain'
import { formatBrazilPhone } from '@cbrl/br/phone'
import { Typography } from '@cbrl/design'
import Image from 'next/image'
import type { ReactNode } from 'react'
import { PublicUnitList } from './PublicUnitList'

export function UnitPicker({
  org,
  units,
  slug,
  coverageBanner,
}: {
  org: Pick<Org, 'name' | 'branding'>
  units: (Pick<Unit, 'id' | 'name' | 'slug' | 'address'> & { mobile: string | null })[]
  slug: string
  coverageBanner?: ReactNode
}) {
  const { branding } = org
  const hasBanner = branding.bannerUrl !== null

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

      {coverageBanner ? <div className="px-4 pt-4">{coverageBanner}</div> : null}

      <section className="space-y-3 px-4 pt-8">
        <h2 className="text-lg font-semibold">Escolha uma unidade</h2>
        <PublicUnitList
          rows={units.map((u) => ({
            id: u.id,
            name: u.name,
            href: `/${slug}/${u.slug}`,
            detail: [
              u.address
                ? [u.address.street, u.address.neighborhood, u.address.city]
                    .filter(Boolean)
                    .join(', ')
                : null,
              u.mobile ? `WhatsApp ${formatBrazilPhone(u.mobile)}` : null,
            ]
              .filter(Boolean)
              .join(' · '),
          }))}
        />
      </section>

      <footer className="text-muted-foreground px-4 pt-12 text-center text-xs">
        Powered by Oilio
      </footer>
    </main>
  )
}
