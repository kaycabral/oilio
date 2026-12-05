import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import sharp from 'sharp'
import {
  SPLASH_BACKGROUND,
  SPLASH_DEVICES,
  splashPath,
  type SplashScheme,
} from '../src/shared/pwa/splash-screens'

const ROOT = join(import.meta.dirname, '..')
const ICON = join(ROOT, 'public/icons/icon-source.svg')
const ICON_SHARE = 0.28

async function main(): Promise<void> {
  await mkdir(join(ROOT, 'public/splash'), { recursive: true })
  for (const device of SPLASH_DEVICES) {
    const width = device.width * device.ratio
    const height = device.height * device.ratio
    const iconSize = Math.round(Math.min(width, height) * ICON_SHARE)
    const icon = await sharp(ICON).resize(iconSize, iconSize).png().toBuffer()
    for (const scheme of ['light', 'dark'] as const satisfies SplashScheme[]) {
      await sharp({
        create: { width, height, channels: 4, background: SPLASH_BACKGROUND[scheme] },
      })
        .composite([{ input: icon, gravity: 'center' }])
        .png({ compressionLevel: 9, palette: true })
        .toFile(join(ROOT, 'public', splashPath(device, scheme)))
    }
  }
}

await main()
