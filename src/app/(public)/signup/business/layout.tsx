import { AuthHeaderAction } from '@/components/auth-brand'
import { AuthPlansSection } from '@/components/auth-plans-section'
import { LoginPhoto } from '@/components/login-photo'
import { OilioBrand } from '@/components/marketing/MarketingHeader'
import { AuthLayout } from '@cbrl/design'

export default function SignupBusinessLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthLayout
      brand={<OilioBrand />}
      headerActions={<AuthHeaderAction />}
      visual={<LoginPhoto />}
      after={<AuthPlansSection />}
    >
      {children}
    </AuthLayout>
  )
}
