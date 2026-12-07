import { MarketingFooter } from '@/components/marketing/MarketingFooter'
import { MarketingHeader } from '@/components/marketing/MarketingHeader'
import { SITE_CONTAINER } from '@cbrl/design'

export function MarketingShell({ children }: { children: React.ReactNode }) {
  return (
    <>
      <MarketingHeader />
      <main className={SITE_CONTAINER}>{children}</main>
      <MarketingFooter />
    </>
  )
}
