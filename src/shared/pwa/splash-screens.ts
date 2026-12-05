export type SplashScheme = 'light' | 'dark'

export type SplashDevice = { width: number; height: number; ratio: number }

export const SPLASH_DEVICES: readonly SplashDevice[] = [
  { width: 440, height: 956, ratio: 3 },
  { width: 402, height: 874, ratio: 3 },
  { width: 430, height: 932, ratio: 3 },
  { width: 393, height: 852, ratio: 3 },
  { width: 428, height: 926, ratio: 3 },
  { width: 390, height: 844, ratio: 3 },
  { width: 375, height: 812, ratio: 3 },
  { width: 414, height: 896, ratio: 3 },
  { width: 414, height: 896, ratio: 2 },
  { width: 414, height: 736, ratio: 3 },
  { width: 375, height: 667, ratio: 2 },
  { width: 820, height: 1180, ratio: 2 },
  { width: 834, height: 1194, ratio: 2 },
  { width: 1024, height: 1366, ratio: 2 },
]

export const SPLASH_BACKGROUND: Record<SplashScheme, string> = {
  light: '#ffffff',
  dark: '#0a0a0a',
}

export function splashPath(device: SplashDevice, scheme: SplashScheme): string {
  const w = device.width * device.ratio
  const h = device.height * device.ratio
  return `/splash/${w}x${h}-${scheme}.png`
}

export function splashStartupImages(): { url: string; media: string }[] {
  return SPLASH_DEVICES.flatMap((device) =>
    (['light', 'dark'] as const).map((scheme) => ({
      url: splashPath(device, scheme),
      media:
        `(device-width: ${device.width}px) and (device-height: ${device.height}px) and ` +
        `(-webkit-device-pixel-ratio: ${device.ratio}) and (orientation: portrait) and ` +
        `(prefers-color-scheme: ${scheme})`,
    })),
  )
}
