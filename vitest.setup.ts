import { installJsdomPolyfills, matchesWidthQuery } from '@cbrl/testing/vitest/jsdom'
import '@testing-library/jest-dom/vitest'

function useViewportAwareMediaAndInertPointerCapture() {
  if (typeof window === 'undefined' || typeof Element === 'undefined') return
  window.matchMedia = (query: string): MediaQueryList => {
    const list = new EventTarget()
    return Object.assign(list, {
      matches: matchesWidthQuery(query, window.innerWidth),
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
    })
  }
  Element.prototype.hasPointerCapture = () => false
  Element.prototype.setPointerCapture = () => {}
  Element.prototype.releasePointerCapture = () => {}
}

useViewportAwareMediaAndInertPointerCapture()
installJsdomPolyfills()
