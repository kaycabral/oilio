import { describe, expect, it } from 'vitest'
import {
  checkOrgLogoFile,
  checkOrgLogoInput,
  fitWithin,
  isOrgLogoMime,
  orgLogoPath,
  orgLogoPathFromUrl,
  parseOrgLogoKind,
  receiptLogoStatus,
  toPrintLogo,
} from './org-logo'

describe('checkOrgLogoFile', () => {
  it('accepts a small webp', () => {
    expect(checkOrgLogoFile({ type: 'image/webp', size: 1000 })).toEqual({
      ok: true,
      mime: 'image/webp',
    })
  })

  it('rejects svg', () => {
    expect(checkOrgLogoFile({ type: 'image/svg+xml', size: 10 }).ok).toBe(false)
  })

  it('rejects an empty file', () => {
    expect(checkOrgLogoFile({ type: 'image/png', size: 0 }).ok).toBe(false)
  })

  it('rejects a file over 256 KB', () => {
    expect(checkOrgLogoFile({ type: 'image/jpeg', size: 256 * 1024 + 1 }).ok).toBe(false)
  })
})

describe('checkOrgLogoInput', () => {
  it('accepts any raster image up to 5 MB', () => {
    expect(checkOrgLogoInput({ type: 'image/heic', size: 5 * 1024 * 1024 })).toBeNull()
  })

  it('rejects svg and non-images', () => {
    expect(checkOrgLogoInput({ type: 'image/svg+xml', size: 1 })).not.toBeNull()
    expect(checkOrgLogoInput({ type: 'application/pdf', size: 1 })).not.toBeNull()
  })

  it('rejects input over 5 MB', () => {
    expect(checkOrgLogoInput({ type: 'image/png', size: 5 * 1024 * 1024 + 1 })).toContain('5 MB')
  })
})

describe('orgLogoPath', () => {
  it('puts the logo under the org folder with the mime extension', () => {
    expect(orgLogoPath('org-1', 'image/jpeg', 42)).toBe('org-1/logo-42.jpg')
    expect(orgLogoPath('org-1', 'image/png', 42, 'receipt')).toBe('org-1/receipt-42.png')
    expect(isOrgLogoMime('image/gif')).toBe(false)
  })
})

describe('fitWithin', () => {
  it('scales the longest side down to the max', () => {
    expect(fitWithin(2048, 1024, 512)).toEqual({ width: 512, height: 256 })
  })

  it('never upscales', () => {
    expect(fitWithin(100, 50, 512)).toEqual({ width: 100, height: 50 })
  })
})

describe('orgLogoPathFromUrl', () => {
  const base = 'https://x.supabase.co/storage/v1/object/public/org-logos/'

  it('extracts the path of a logo of the same org', () => {
    expect(orgLogoPathFromUrl(`${base}org-1/logo-1.webp?v=2`, 'org-1')).toBe('org-1/logo-1.webp')
  })

  it('ignores external urls, other orgs and traversal', () => {
    expect(orgLogoPathFromUrl(null, 'org-1')).toBeNull()
    expect(orgLogoPathFromUrl('https://example.com/logo.png', 'org-1')).toBeNull()
    expect(orgLogoPathFromUrl(`${base}org-2/logo-1.webp`, 'org-1')).toBeNull()
    expect(orgLogoPathFromUrl(`${base}org-1/../org-2/x.webp`, 'org-1')).toBeNull()
  })
})

describe('print logo', () => {
  function image(width: number, height: number, paint: (x: number, y: number) => number[]) {
    const rgba = new Uint8ClampedArray(width * height * 4)
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) rgba.set(paint(x, y), (y * width + x) * 4)
    return rgba
  }
  const inside = (x: number, y: number) => x >= 1 && x <= 2 && y >= 1 && y <= 2

  it('reads the logo kind, defaulting to the public one', () => {
    expect(parseOrgLogoKind('receipt')).toBe('receipt')
    expect(parseOrgLogoKind('public')).toBe('public')
    expect(parseOrgLogoKind(null)).toBe('public')
  })

  it('keeps a dark mark on a light background as black ink, cropped', () => {
    const rgba = image(4, 4, (x, y) => (inside(x, y) ? [200, 0, 0, 255] : [255, 255, 255, 255]))
    const print = toPrintLogo(rgba, 4, 4)
    expect(print.box).toEqual({ x: 1, y: 1, width: 2, height: 2 })
    expect(Array.from(print.pixels.slice(0, 4))).toEqual([255, 255, 255, 255])
    expect(Array.from(print.pixels.slice(20, 24))).toEqual([0, 0, 0, 255])
  })

  it('inverts a light mark on a dark background so the background prints no ink', () => {
    const rgba = image(4, 4, (x, y) => (inside(x, y) ? [255, 220, 0, 255] : [180, 0, 0, 255]))
    const print = toPrintLogo(rgba, 4, 4)
    expect(print.box).toEqual({ x: 1, y: 1, width: 2, height: 2 })
    expect(Array.from(print.pixels.slice(0, 4))).toEqual([255, 255, 255, 255])
  })

  it('treats transparency as paper and finds no ink in a blank image', () => {
    const print = toPrintLogo(
      image(2, 2, () => [0, 0, 0, 0]),
      2,
      2,
    )
    expect(print.box).toBeNull()
  })
})

describe('receiptLogoStatus', () => {
  it('explains which logo the receipt prints', () => {
    const none = { receiptLogoUrl: null, publicLogoUrl: null }
    expect(receiptLogoStatus({ ...none, drafting: true })).toMatch(/Prévia/)
    expect(receiptLogoStatus({ ...none, drafting: false, receiptLogoUrl: 'u' })).toMatch(/própria/)
    expect(receiptLogoStatus({ ...none, drafting: false, publicLogoUrl: 'u' })).toMatch(/negócio/)
    expect(receiptLogoStatus({ ...none, drafting: false })).toMatch(/Sem logo/)
  })
})
