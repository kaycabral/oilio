import type { CatalogStatus } from './use-pos-catalog'

export function CatalogNotice({ status }: { status: CatalogStatus }) {
  if (status === 'ready') return null
  return (
    <p role="status" className="text-muted-foreground px-4 pt-3 text-sm sm:px-6">
      {status === 'loading'
        ? 'Carregando o catálogo…'
        : 'Catálogo indisponível. Abra o caixa com internet uma vez neste aparelho para usá-lo sem conexão.'}
    </p>
  )
}
