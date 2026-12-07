import { placeholderName } from '@/features/catalog/core/scan'
import type { OilioClient } from '@/shared/db/client'
import { must } from '@/shared/db/query'

/**
 * @remarks Once the shared base names a product, every scanned catalog item still
 * carrying the placeholder takes the new name, across orgs. `db` is the trusted
 * cron client (service role); a name an org typed itself is never touched.
 */
export async function renameScanPlaceholders(
  db: OilioClient,
  renamed: readonly { readonly gtin14: string; readonly name: string }[],
  now: Date = new Date(),
): Promise<void> {
  for (const { gtin14, name } of renamed) {
    must(
      await db
        .from('catalog_items')
        .update({ name, updated_at: now.toISOString() })
        .eq('kind', 'product')
        .eq('gtin14', gtin14)
        .eq('name', placeholderName(gtin14)),
    )
  }
}
