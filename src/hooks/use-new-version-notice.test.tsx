import { renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useNewVersionNotice } from './use-new-version-notice'

type ToastOptions = {
  duration: number
  dismissible?: boolean
  action: { label: string; onClick: () => void }
  onDismiss: () => void
}
const toastMock = vi.hoisted(() =>
  Object.assign(vi.fn<(title: string, options: ToastOptions) => void>(), {
    dismiss: vi.fn<(id: string) => void>(),
  }),
)
vi.mock('sonner', () => ({ toast: toastMock }))

function serve(version: string) {
  vi.stubGlobal(
    'fetch',
    vi.fn(() => Promise.resolve(new Response(JSON.stringify({ version }), { status: 200 }))),
  )
}

beforeEach(() => {
  toastMock.mockReset()
  vi.stubEnv('NEXT_PUBLIC_APP_VERSION', 'build-a')
})

afterEach(() => {
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('useNewVersionNotice', () => {
  it('shows a persistent toast with a reload action when a newer build is live', async () => {
    serve('build-b')
    renderHook(() => useNewVersionNotice())
    window.dispatchEvent(new Event('focus'))
    await waitFor(() => expect(toastMock).toHaveBeenCalledTimes(1))
    const [title, options] = toastMock.mock.calls[0]!
    expect(title).toBe('Nova versão do Oilio disponível')
    expect(options.duration).toBe(Infinity)
    expect(options.action.label).toBe('Atualizar')
  })

  it('can be swiped away and stays quiet until the next interval', async () => {
    serve('build-b')
    renderHook(() => useNewVersionNotice())
    window.dispatchEvent(new Event('focus'))
    await waitFor(() => expect(toastMock).toHaveBeenCalledTimes(1))
    const [, options] = toastMock.mock.calls[0]!
    expect(options.dismissible).not.toBe(false)
    options.onDismiss()
    window.dispatchEvent(new Event('focus'))
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(toastMock).toHaveBeenCalledTimes(1)
  })

  it('rechecks when the page is restored from the back-forward cache', async () => {
    serve('build-b')
    renderHook(() => useNewVersionNotice())
    window.dispatchEvent(new Event('pageshow'))
    await waitFor(() => expect(toastMock).toHaveBeenCalledTimes(1))
  })

  it('stays quiet while the same build is live', async () => {
    serve('build-a')
    renderHook(() => useNewVersionNotice())
    window.dispatchEvent(new Event('focus'))
    await waitFor(() => expect(fetch).toHaveBeenCalled())
    expect(toastMock).not.toHaveBeenCalled()
  })

  it('does not check at all in an unversioned build', () => {
    vi.stubEnv('NEXT_PUBLIC_APP_VERSION', undefined)
    serve('build-b')
    renderHook(() => useNewVersionNotice())
    window.dispatchEvent(new Event('focus'))
    expect(fetch).not.toHaveBeenCalled()
  })
})
