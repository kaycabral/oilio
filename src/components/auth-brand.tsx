import { BrandMark } from '@/components/brand-mark'
import { Button } from '@cbrl/design'
import Link from 'next/link'

export function AuthBrand() {
  return (
    <Link href="/" className="text-title flex items-center gap-2 font-semibold tracking-tight">
      <BrandMark className="size-8" />
      Oilio
    </Link>
  )
}

export function AuthHeaderAction() {
  return (
    <Button asChild variant="outline" size="sm">
      <Link href="/">Conheça o Oilio</Link>
    </Button>
  )
}
