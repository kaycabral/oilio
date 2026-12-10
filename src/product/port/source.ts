import type { StoredProduct } from '../schema'

export interface ProductSource {
  findByGtin14(gtin14: string): Promise<StoredProduct | null>

  searchByName(query: string, limit: number): Promise<StoredProduct[]>
}
