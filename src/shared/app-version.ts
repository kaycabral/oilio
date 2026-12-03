/** @remarks The build this bundle came from (commit SHA, inlined at build time); empty outside a CI/Vercel build, which turns the new-version check off. */
export function appVersion(): string | null {
  return process.env.NEXT_PUBLIC_APP_VERSION ?? null
}

/** @remarks Whether the server answers with a different build than the one running in the browser. */
export function isNewerBuild(running: string | null, served: unknown): boolean {
  return Boolean(running) && typeof served === 'string' && served !== '' && served !== running
}
