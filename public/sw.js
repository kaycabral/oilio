const PAGES = 'oilio-pages-v1'
const ASSETS = 'oilio-assets-v1'
const SHELLS = 'oilio-shells-v1'
const KEEP = new Set([PAGES, ASSETS, SHELLS])
const OFFLINE_PAGES = new Set(['/pos'])
const AGENDA_PAGE = '/agenda'
const AGENDA_SHELL = '/agenda/offline'
const STATIC_ASSET = /\/_next\/static\/[^"'\s)\\]+/g

self.addEventListener('install', (event) => {
  event.waitUntil(keepAgendaShell().catch(() => undefined))
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => !KEEP.has(key)).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('message', (event) => {
  if (event.data === 'forget-pages') event.waitUntil(caches.delete(PAGES))
})

async function keepAssetsOf(html) {
  const urls = [...new Set(html.match(STATIC_ASSET) ?? [])]
  const cache = await caches.open(ASSETS)
  await Promise.all(
    urls.map(async (url) => {
      if (await cache.match(url)) return
      try {
        const response = await fetch(url)
        if (response.ok) await cache.put(url, response)
      } catch {
        return
      }
    }),
  )
}

function isPlainPage(response) {
  const contentType = response.headers.get('content-type') ?? ''
  return (
    response.ok &&
    !response.redirected &&
    response.type === 'basic' &&
    contentType.includes('text/html')
  )
}

async function keepAgendaShell() {
  const response = await fetch(AGENDA_SHELL, { cache: 'no-store', credentials: 'omit' })
  if (!isPlainPage(response)) return
  const cache = await caches.open(SHELLS)
  await cache.put(AGENDA_SHELL, response.clone())
  await keepAssetsOf(await response.text())
}

async function agendaOrShell(event) {
  try {
    const response = await fetch(event.request)
    event.waitUntil(
      caches
        .match(AGENDA_SHELL, { cacheName: SHELLS })
        .then((cached) => (cached ? undefined : keepAgendaShell()))
        .catch(() => undefined),
    )
    return response
  } catch (error) {
    const shell = await caches.match(AGENDA_SHELL, { cacheName: SHELLS })
    if (shell) return shell
    throw error
  }
}

async function networkFirstPage(request, path) {
  try {
    const response = await fetch(request)
    if (isPlainPage(response)) {
      const copy = response.clone()
      const cache = await caches.open(PAGES)
      await cache.put(path, copy.clone())
      copy
        .text()
        .then(keepAssetsOf)
        .catch(() => undefined)
    }
    return response
  } catch (error) {
    const cached = await caches.match(path, { cacheName: PAGES })
    if (cached) return cached
    throw error
  }
}

async function cacheFirstAsset(request) {
  const cache = await caches.open(ASSETS)
  const cached = await cache.match(request)
  if (cached) return cached
  const response = await fetch(request)
  if (response.ok) await cache.put(request, response.clone())
  return response
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(cacheFirstAsset(request))
    return
  }
  if (request.mode === 'navigate' && url.pathname === AGENDA_PAGE) {
    event.respondWith(agendaOrShell(event))
    return
  }
  if (request.mode === 'navigate' && OFFLINE_PAGES.has(url.pathname)) {
    event.respondWith(networkFirstPage(request, url.pathname))
  }
})
