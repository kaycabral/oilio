import { AuthHeaderAction } from '@/components/auth-brand'
import { AuthPlansSection } from '@/components/auth-plans-section'
import { LoginPhoto } from '@/components/login-photo'
import { OilioBrand } from '@/components/marketing/MarketingHeader'
import { AuthLayout } from '@cbrl/design'
import type { Metadata } from 'next'

export const metadata: Metadata = { robots: { index: false, follow: false } }

export default function LoginLayout({ children }: { children: React.ReactNode }) {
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
