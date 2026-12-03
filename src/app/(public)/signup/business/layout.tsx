import { AuthHeaderAction } from '@/components/auth-brand'
import { AuthPlansSection } from '@/components/auth-plans-section'
import { LoginPhoto } from '@/components/login-photo'
import { MARKETING_CONTAINER } from '@/components/marketing/container'
import { MarketingHeader } from '@/components/marketing/MarketingHeader'
import { AuthSplitScreen } from '@cbrl/design'

export default function SignupBusinessLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <MarketingHeader actions={<AuthHeaderAction />} />
      <AuthSplitScreen
        className="min-h-[calc(100dvh-3.5rem)]"
        containerClassName={MARKETING_CONTAINER}
        visual={<LoginPhoto />}
      >
        {children}
      </AuthSplitScreen>
      <AuthPlansSection />
    </>
  )
}
