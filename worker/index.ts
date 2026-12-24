import { handleCloud } from './cloud'
import { handleStudy, type Database } from './study'
declare const SHELL_HTML: string

export default {
  async fetch(
    request: Request,
    env: { DB: Database; ASSETS?: { fetch: (request: Request) => Promise<Response> } },
  ) {
    const url = new URL(request.url)
    if (url.pathname.startsWith('/cloud/v1/')) return handleCloud(request, env.DB)
    if (url.pathname.startsWith('/study/v1/')) return handleStudy(request, env.DB)
    if (request.method !== 'GET' && request.method !== 'HEAD')
      return new Response(null, { status: 405 })
    if (url.pathname === '/' || url.pathname === '/index.html') {
      return new Response(request.method === 'HEAD' ? null : SHELL_HTML, {
        headers: { 'Content-Type': 'text/html;charset=utf-8', 'Cache-Control': 'no-cache' },
      })
    }
    if (env.ASSETS) return env.ASSETS.fetch(request)
    return new Response('Not found', { status: 404 })
  },
}
