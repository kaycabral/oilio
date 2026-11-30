import { MARKETING_CONTAINER } from '@/components/marketing/container'
import { MarketingFooter } from '@/components/marketing/MarketingFooter'
import { MarketingHeader } from '@/components/marketing/MarketingHeader'

export function MarketingShell({ children }: { children: React.ReactNode }) {
  return (
    <>
      <MarketingHeader />
      <main className={MARKETING_CONTAINER}>{children}</main>
      <MarketingFooter />
    </>
  )
}
