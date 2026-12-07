import { BrandMark } from '@/components/brand-mark'
import { Button, SiteBrand, SiteHeader } from '@cbrl/design'
import { isSupabaseConfigured } from '@cbrl/supabase'

export function OilioBrand() {
  return (
    <SiteBrand href="/" mark={<BrandMark />}>
      Oilio
    </SiteBrand>
  )
}

export function MarketingHeader({ actions }: { actions?: React.ReactNode } = {}) {
  const authEnabled = isSupabaseConfigured()

  return (
    <SiteHeader
      brand={<OilioBrand />}
      actions={
        actions ?? (
          <nav className="flex items-center gap-1 sm:gap-2">
            <Button asChild variant="ghost" size="sm">
              <a href="/pricing">Preços</a>
            </Button>
            {authEnabled && (
              <>
                <Button asChild variant="ghost" size="sm">
                  <a href="/login">Entrar</a>
                </Button>
                <Button asChild size="sm">
                  <a href="/signup/business">Começar agora</a>
                </Button>
              </>
            )}
          </nav>
        )
      }
    />
  )
}
