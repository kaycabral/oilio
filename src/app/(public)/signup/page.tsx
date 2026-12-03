import { PRIVACY_PATH, TERMS_PATH } from '@/components/legal/paths'
import { OAuthSignInButtons } from '@/components/oauth-sign-in-buttons'
import {
  attributionFromParams,
  attributionToSearchParams,
  isReservedUnitSlug,
  isValidUnitSlug,
} from '@/domain'
import { buildSignupNext } from '@/features/onboarding/core/signup-context'
import { getPublicOrgBundle } from '@/features/self-book/adapters/public-org'
import {
  CUSTOMER_CLAIM_ID_PARAM,
  CUSTOMER_CLAIM_TOKEN_PARAM,
  readCustomerClaim,
} from '@/shared/invite/client-invite'
import { Typography } from '@cbrl/design'
import type { Metadata } from 'next'
import Image from 'next/image'
import { connection } from 'next/server'
import { Suspense } from 'react'

type PageProps = { searchParams: Promise<Record<string, string | undefined>> }

export async function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
  const { from } = await searchParams
  if (from) {
    const bundle = await getPublicOrgBundle(from)
    if (bundle) return { title: `Cadastrar-se — ${bundle.org.name}` }
  }
  return { title: 'Cadastrar-se no Oilio' }
}

export default function PublicSignupPage(props: PageProps) {
  return (
    <Suspense fallback={null}>
      <PublicSignupPageContent {...props} />
    </Suspense>
  )
}

async function PublicSignupPageContent({ searchParams }: PageProps) {
  await connection()
  const params = await searchParams
  const from = params.from
  const bundle = from ? await getPublicOrgBundle(from) : null

  const next = buildSignupNext(resolveBookingTarget(from, bundle != null, params))

  return (
    <main className="mx-auto flex max-w-md flex-col gap-6 px-4 py-12">
      <header className="space-y-3 text-center">
        {bundle?.org.branding.logoUrl ? (
          <div className="bg-background relative mx-auto h-16 w-16 overflow-hidden rounded-full border shadow-sm">
            <Image
              src={bundle.org.branding.logoUrl}
              alt={`Logo de ${bundle.org.name}`}
              fill
              className="object-cover"
              sizes="64px"
              unoptimized
            />
          </div>
        ) : null}
        <Typography variant="pageTitle">Cadastrar-se no Oilio</Typography>
        {bundle ? (
          <p className="text-muted-foreground text-ui">
            Você está sendo encaminhado por{' '}
            <strong className="text-foreground">{bundle.org.name}</strong> pra agendar com eles. Sua
            conta funciona em qualquer estabelecimento da plataforma.
          </p>
        ) : (
          <p className="text-muted-foreground text-ui">
            Use sua conta Google ou receba um código por e-mail.
          </p>
        )}
      </header>
      <OAuthSignInButtons
        next={next}
        legalNotice={
          <p className="text-muted-foreground text-caption text-center">
            Ao continuar, você concorda com nossos{' '}
            <a href={TERMS_PATH} className="hover:text-foreground underline underline-offset-2">
              Termos
            </a>{' '}
            e a{' '}
            <a href={PRIVACY_PATH} className="hover:text-foreground underline underline-offset-2">
              Política de Privacidade
            </a>
            .
          </p>
        }
      />
    </main>
  )
}

function resolveBookingTarget(
  orgSlug: string | undefined,
  hasOrg: boolean,
  params: Record<string, string | undefined>,
): string | null {
  if (!hasOrg || !orgSlug) return null
  const unitSlug = params.unit
  const hasUnit = !!unitSlug && isValidUnitSlug(unitSlug) && !isReservedUnitSlug(unitSlug)
  const path = hasUnit ? `/${orgSlug}/${unitSlug}` : `/${orgSlug}`
  return `${path}${attributionSuffix(params)}`
}

function attributionSuffix(params: Record<string, string | undefined>): string {
  const attribution = attributionFromParams((key) => params[key] ?? null)
  const search = attributionToSearchParams(attribution)
  const claim = readCustomerClaim((key) => params[key])
  if (claim) {
    search.set(CUSTOMER_CLAIM_ID_PARAM, claim.customerId)
    search.set(CUSTOMER_CLAIM_TOKEN_PARAM, claim.token)
  }
  const query = search.toString()
  return query ? `?${query}` : ''
}
