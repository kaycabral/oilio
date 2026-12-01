import type { Json } from '@/shared/db/database.types'

export type JsonObject = { [key: string]: Json | undefined }

export function jsonObject(value: Json | null | undefined): JsonObject {
  if (value === null || value === undefined) return {}
  if (typeof value !== 'object' || Array.isArray(value)) return {}
  return value
}
