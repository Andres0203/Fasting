import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { extname, resolve } from 'node:path'

const dist = resolve(import.meta.dirname, '../../../dist')
const contentTypes: Record<string, string> = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2',
  '.png': 'image/png', '.webmanifest': 'application/manifest+json',
}

export async function startPwaLab(script: string) {
  const worker = await readFile(resolve(dist, 'sw.js'), 'utf8')
  let release = 'A'
  const server = createServer(async (request, response) => {
    const { pathname } = new URL(request.url!, 'http://localhost')
    const headers = (type: string) => ({ 'Content-Type': type, 'Cache-Control': 'no-store' })
    if (pathname === '/sw.js') {
      // Use the actual built Workbox worker in both releases. Distinct bytes
      // trigger the real browser lifecycle without changing production assets.
      response.writeHead(200, headers('text/javascript')).end(worker + '\n// Lab release ' + release)
      return
    }
    if (pathname === '/lab.js') {
      response.writeHead(200, headers('text/javascript')).end(script)
      return
    }
    const path = pathname === '/' ? '/index.html' : pathname
    if (!/^\/(?:index\.html|manifest\.webmanifest|(?:assets|icons)\/[\w.-]+)$/.test(path)) {
      response.writeHead(404).end()
      return
    }
    try {
      const data = await readFile(resolve(dist, '.' + path))
      response.writeHead(200, headers(contentTypes[extname(path)] ?? 'application/octet-stream')).end(data)
    } catch {
      response.writeHead(404).end()
    }
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    publishB: () => { release = 'B' },
    close: () => { server.closeAllConnections(); server.close() },
  }
}
