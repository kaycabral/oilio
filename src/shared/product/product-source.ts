import { SupabaseProductSource, type ProductSource } from '@/product'
import { sessionDb } from '@/shared/db/client'
import 'server-only'

/** @remarks The product base as the session user (RLS: any signed-in user reads and contributes). */
export async function getProductSource(): Promise<ProductSource> {
  return new SupabaseProductSource(await sessionDb())
}
