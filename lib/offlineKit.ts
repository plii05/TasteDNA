const directory = 'td-offline-index',
  pointer = '/offline-current'
const cacheName = /^td-static-[a-f0-9]{20}$/
export function safeFile(s: string) {
  return (
    typeof s === 'string' &&
    !s.includes('..') &&
    /^\/(?:offline-shell\.html|taste-(?:192|512)\.png|apple-touch-icon\.png|favicon\.svg|manifest\.webmanifest|(?:art|studio)\/[a-zA-Z0-9_-]+\.webp|_next\/static\/[a-zA-Z0-9_.\-/]+\.(?:js|css|woff2?|webp|png|svg))$/.test(
      s,
    )
  )
}
export async function inventory() {
  const res = await fetch('/offline-list.json', {
    credentials: 'omit',
    cache: 'no-store',
    redirect: 'error',
  })
  if (!res.ok) throw Error()
  const { version, files, bytes } = (await res.json()) as {
    version: string
    files: string[]
    bytes: number
  }
  const name = 'td-static-' + version
  if (
    !cacheName.test(name) ||
    !Array.isArray(files) ||
    !files.length ||
    files.length > 15000 ||
    !files.every(safeFile) ||
    !files.includes('/offline-shell.html') ||
    !Number.isSafeInteger(bytes) ||
    bytes <= 0
  )
    throw Error()
  return { name, files, bytes }
}
export async function installed() {
  const r = await caches.match(pointer, { cacheName: directory })
  return r ? await r.text() : ''
}
export async function clearKit() {
  await caches.delete(directory)
  for (const key of await caches.keys()) if (cacheName.test(key)) await caches.delete(key)
  const reg = await navigator.serviceWorker.getRegistration('/')
  if (reg?.active?.scriptURL === location.origin + '/taste-sw.js') await reg.unregister()
}
export async function installKit(
  pack: Awaited<ReturnType<typeof inventory>>,
  notify: (n: number) => void,
) {
  const prior = await installed()
  await navigator.serviceWorker.register('/taste-sw.js', { scope: '/' })
  const store = await caches.open(pack.name)
  try {
    for (let i = 0; i < pack.files.length; i += 10) {
      const batch = pack.files.slice(i, i + 10)
      await store.addAll(
        batch.map(
          (f) =>
            new Request(location.origin + f, {
              credentials: 'omit',
              redirect: 'error',
              cache: 'reload',
            }),
        ),
      )
      notify(Math.round((100 * Math.min(i + 10, pack.files.length)) / pack.files.length))
    }
    const html = await store.match('/offline-shell.html')
    if (
      !html ||
      !html.headers.get('content-type')?.includes('text/html') ||
      /<meta name="tastedna-(server|cloud|study)"/i.test(await html.text())
    )
      throw Error()
    const index = await caches.open(directory)
    await index.put(pointer, new Response(pack.name))
  } catch (e) {
    if (prior !== pack.name) await caches.delete(pack.name)
    throw e
  }
  if (cacheName.test(prior) && prior !== pack.name) await caches.delete(prior)
}
