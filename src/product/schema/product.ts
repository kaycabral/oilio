export const PRODUCT_SOURCES = ['official', 'external', 'org-contributed'] as const

export type ProductSourceKind = (typeof PRODUCT_SOURCES)[number]

export interface ProductMeasures {
  readonly weightGrams?: number
  readonly heightMm?: number
  readonly widthMm?: number
  readonly depthMm?: number
}

export type StoredProduct = {
  gtin14: string
  name: string
  description: string | null
  brand: string | null
  photoUrl: string | null
  measures: ProductMeasures | null
  ncm: string | null
  cest: string | null
  utrib: string | null
  category: string | null
  source: ProductSourceKind
  createdAt: Date
  updatedAt: Date
}

export type NewProduct = Pick<StoredProduct, 'gtin14' | 'name' | 'source'> &
  Partial<Omit<StoredProduct, 'gtin14' | 'name' | 'source'>>
