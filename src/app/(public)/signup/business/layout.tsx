import { AuthBrand, AuthHeaderAction } from '@/components/auth-brand'
import { AuthPlansSection } from '@/components/auth-plans-section'
import { LoginVisual } from '@/components/LoginVisual'
import { AuthSplitScreen } from '@cbrl/design'

export default function SignupBusinessLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <AuthSplitScreen
        brand={<AuthBrand />}
        headerAction={<AuthHeaderAction />}
        visual={<LoginVisual />}
      >
        {children}
      </AuthSplitScreen>
      <AuthPlansSection />
    </>
  )
}
