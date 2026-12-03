'use server'

import {
  suggestionFromResult,
  type ProductSuggestion,
} from '@/features/catalog/core/catalog-item-form'
import { MIN_SEARCH_TERM_LENGTH, normalizeSearchTerm, searchProductsByName } from '@/product'
import { requireCan } from '@/shared/org/membership'
import { getProductSource } from '@/shared/product/product-source'
import { logProductTelemetry } from '@/shared/product/product-telemetry'
import { logger, withActionContext } from '@cbrl/log'

export const searchProductsByNameForForm = withActionContext(
  async (rawQuery: string): Promise<ProductSuggestion[]> => {
    const ctx = await requireCan('canManageCatalog')
    if (!ctx.ok) return []

    try {
      const startedAt = Date.now()
      const results = await searchProductsByName(await getProductSource(), rawQuery)
      const latencyMs = Date.now() - startedAt

      const queryLen = normalizeSearchTerm(rawQuery).length
      if (queryLen >= MIN_SEARCH_TERM_LENGTH) {
        logProductTelemetry({
          event: 'product_search',
          queryLen,
          resultCount: results.length,
          latencyMs,
        })
      }

      return results.map(suggestionFromResult)
    } catch (err) {
      logger.error('base search failed; degrading to manual', {
        scope: 'searchProductsByNameForForm',
        err,
      })
      return []
    }
  },
)
