import { SupabaseProductSource, type ProductSource } from '@/product'
import { sessionDb } from '@/shared/db/client'
import 'server-only'

/** @remarks The product base as the session user: read-only (writes are the service role's, #242). */
export async function getProductSource(): Promise<ProductSource> {
  return new SupabaseProductSource(await sessionDb())
}
