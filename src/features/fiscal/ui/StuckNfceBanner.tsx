import { Banner, BannerDescription, BannerTitle } from '@cbrl/design'
import Link from 'next/link'

export function StuckNfceBanner({ orderIds }: { orderIds: readonly string[] }) {
  if (orderIds.length === 0) return null
  const one = orderIds.length === 1
  return (
    <Banner tone="warning" role="alert" aria-label="Notas fiscais pendentes">
      <BannerTitle>
        {one
          ? 'Uma nota fiscal não foi confirmada pela SEFAZ'
          : `${orderIds.length} notas fiscais não foram confirmadas pela SEFAZ`}
      </BannerTitle>
      <BannerDescription>
        As tentativas automáticas acabaram. Abra a venda e emita a nota de novo: o Oilio confere com
        a SEFAZ antes, sem duplicar.
      </BannerDescription>
      <BannerDescription className="flex flex-wrap gap-3">
        {orderIds.map((id, index) => (
          <Link key={id} href={`/orders/${id}`} className="underline underline-offset-2">
            {one ? 'Abrir a venda' : `Venda ${index + 1}`}
          </Link>
        ))}
      </BannerDescription>
    </Banner>
  )
}
