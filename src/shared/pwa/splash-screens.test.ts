import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SPLASH_DEVICES, splashStartupImages } from './splash-screens'

describe('splashStartupImages', () => {
  it('lists a light and a dark image for every device', () => {
    expect(splashStartupImages()).toHaveLength(SPLASH_DEVICES.length * 2)
  })

  it('matches each image to its device and color scheme', () => {
    expect(splashStartupImages()).toContainEqual({
      url: '/splash/1179x2556-dark.png',
      media:
        '(device-width: 393px) and (device-height: 852px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait) and (prefers-color-scheme: dark)',
    })
  })

  it('points only at images that exist in public/', () => {
    for (const { url } of splashStartupImages()) {
      expect(existsSync(join(process.cwd(), 'public', url)), url).toBe(true)
    }
  })
})
