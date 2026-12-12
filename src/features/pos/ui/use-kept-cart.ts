'use client'

import {
  type Cart,
  cartSnapshot,
  EMPTY_CART,
  type PosProduct,
  restoreCart,
} from '@/features/pos/core/cart'
import { useEffect, useRef, useState } from 'react'

function cartKey(unitId: string): string {
  return `oilio:pos-cart:${unitId}`
}

/** @remarks The open sale survives a reload on this device, per unit, until it is closed or cleared. */
export function useKeptCart(unitId: string, products: readonly PosProduct[]) {
  const [cart, setCart] = useState<Cart>(EMPTY_CART)
  const restored = useRef(false)

  useEffect(() => {
    try {
      setCart(restoreCart(window.localStorage.getItem(cartKey(unitId)), products))
    } catch {
      setCart(EMPTY_CART)
    }
    restored.current = true
  }, [unitId, products])

  useEffect(() => {
    if (!restored.current) return
    try {
      if (cart.lines.length === 0) window.localStorage.removeItem(cartKey(unitId))
      else window.localStorage.setItem(cartKey(unitId), cartSnapshot(cart))
    } catch {
      return
    }
  }, [cart, unitId])

  return [cart, setCart] as const
}
