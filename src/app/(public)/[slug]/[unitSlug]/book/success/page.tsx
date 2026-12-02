import type { Appointment } from '@/domain'
import {
  listPublicUnitProfessionals,
  listPublicUnitServices,
} from '@/features/self-book/adapters/public-booking'
import { getPublicOrgSummary } from '@/features/self-book/adapters/public-org'
import { sessionDb } from '@/shared/db/client'
import { appointmentFromRow } from '@/shared/db/mappers/appointment'
import { must } from '@/shared/db/query'
import { formatBRLFromCents } from '@cbrl/br/money'
import { Banner, BannerDescription, BannerTitle, Typography } from '@cbrl/design'
import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { connection } from 'next/server'
import { Suspense } from 'react'

async function getOwnAppointment(orgId: string, apptId: string): Promise<Appointment | null> {
  const db = await sessionDb()
  const row = must(
    await db.from('appointments').select('*').eq('org_id', orgId).eq('id', apptId).maybeSingle(),
  )
  return row ? appointmentFromRow(row) : null
}

type PageProps = {
  params: Promise<{ slug: string; unitSlug: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { slug } = await params
  return { title: `Agendamento confirmado — ${slug}` }
}

export default function WizardSuccessPage(props: PageProps) {
  return (
    <Suspense fallback={null}>
      <WizardSuccessPageContent {...props} />
    </Suspense>
  )
}

async function WizardSuccessPageContent({ params, searchParams }: PageProps) {
  await connection()
  const { slug, unitSlug } = await params
  const sp = await searchParams
  const apptId = typeof sp.appt === 'string' ? sp.appt : null
  if (!apptId) notFound()

  const summary = await getPublicOrgSummary(slug)
  if (!summary) notFound()
  const unit = summary.units.find((u) => u.slug === unitSlug)
  if (!unit) notFound()

  const appointment = await getOwnAppointment(summary.org.id, apptId)
  if (!appointment) notFound()
  if (appointment.unitId !== unit.id) notFound()

  const [services, professionals] = await Promise.all([
    listPublicUnitServices(summary.org.id, unit.id),
    listPublicUnitProfessionals(summary.org.id, unit.id),
  ])
  const service = services.find((s) => s.id === appointment.serviceId)
  const memberOperation = professionals.find((p) => p.id === appointment.memberOperationId)
  const unitDoc = unit

  const fmt = new Intl.DateTimeFormat('pt-BR', {
    timeZone: unit.timezone,
    weekday: 'long',
    day: '2-digit',
    month: 'long',
    hour: '2-digit',
    minute: '2-digit',
  })
  const startLabel = fmt.format(new Date(appointment.startAt))
  const priceLabel = formatBRLFromCents(appointment.servicePriceCentsSnapshot)

  return (
    <main className="mx-auto max-w-md space-y-5 px-4 py-10">
      <Typography variant="pageTitle">Agendamento confirmado</Typography>
      <Banner tone="success">
        <BannerTitle>Sua reserva foi enviada</BannerTitle>
        <BannerDescription>
          O estabelecimento receberá sua reserva. Você pode fechar esta página.
        </BannerDescription>
        <BannerDescription className="text-xs">
          Código: <code>{apptId.slice(0, 8)}</code>
        </BannerDescription>
      </Banner>

      <dl className="text-ui grid grid-cols-[max-content,1fr] gap-x-4 gap-y-1">
        <dt className="text-muted-foreground">Serviço</dt>
        <dd>
          {service?.name ?? 'Serviço'} · {appointment.serviceDurationMinutesSnapshot} min ·{' '}
          {priceLabel}
        </dd>
        <dt className="text-muted-foreground">Profissional</dt>
        <dd>{memberOperation?.name ?? '—'}</dd>
        <dt className="text-muted-foreground">Quando</dt>
        <dd>{startLabel}</dd>
        <dt className="text-muted-foreground">Onde</dt>
        <dd>
          {unitDoc.name}
          {unitDoc.mobile ? (
            <>
              {' · '}
              <a
                className="underline-offset-2 hover:underline"
                href={`https://wa.me/${unitDoc.mobile}`}
                target="_blank"
                rel="noreferrer"
              >
                WhatsApp
              </a>
            </>
          ) : null}
        </dd>
      </dl>

      <div>
        <Link href={`/${slug}/${unitSlug}`} className="text-interactive text-ui underline">
          Voltar ao catálogo
        </Link>
      </div>
    </main>
  )
}
