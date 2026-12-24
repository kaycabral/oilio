'use client'

import {
  cartSnapshot,
  EMPTY_CART,
  restoreCart,
  type Cart,
  type PosProduct,
} from '@/features/pos/core/cart'
import { useEffect, useRef, useState } from 'react'

function cartKey(unitId: string): string {
  return `oilio:pos-cart:${unitId}`
}

/** @remarks The sale on screen survives a reload: it is kept on the device per unit. */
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
