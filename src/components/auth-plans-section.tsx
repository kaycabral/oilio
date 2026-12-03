import { MARKETING_CONTAINER } from '@/components/marketing/container'
import { PricingFaq } from '@/components/pricing/PricingFaq'
import { PricingTiers } from '@/components/pricing/PricingTiers'
import { Typography, cn } from '@cbrl/design'

export function AuthPlansSection() {
  return (
    <div className={cn(MARKETING_CONTAINER, 'flex flex-col gap-16 pt-16 pb-24')}>
      <section className="flex flex-col items-center gap-8">
        <Typography as="h2" variant="h2" className="text-center">
          Conferir planos
        </Typography>
        <PricingTiers />
      </section>
      <PricingFaq />
    </div>
  )
}
