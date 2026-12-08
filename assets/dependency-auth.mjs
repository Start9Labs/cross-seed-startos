import { readFileSync } from 'node:fs'
import http from 'node:http'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { isWithin } from './paths.mjs'

const qbittorrent = new URL(process.env.QBT_URL)
const prowlarr = new URL(process.env.PROWLARR_URL)
const port = Number(process.env.SHIM_PORT)
const loopback = '127.0.0.1'
const shimOrigin = `http://${loopback}:${port}`
// Unset searches every torrent; an empty list searches none.
const searchFolders = process.env.SEARCH_FOLDERS
  ? JSON.parse(process.env.SEARCH_FOLDERS)
  : null

function readKey(res, keyPath) {
  try {
    const key = readFileSync(keyPath, 'utf8').trim()
    if (key) return key
  } catch {}
  res.writeHead(503).end('Dependency API key is unavailable')
}

function upstreamFailed(res) {
  if (res.headersSent) res.destroy()
  else res.writeHead(502).end('Dependency request failed')
}

function handleQbittorrent(req, res, url) {
  if (
    url.pathname === '/api/v2/auth/login' ||
    url.pathname === '/api/v2/auth/logout'
  ) {
    req.resume()
    res.writeHead(200, {
      'Content-Type': 'text/plain',
      'Set-Cookie': 'SID=startos; HttpOnly; path=/',
    })
    res.end('Ok.')
    return
  }
  const key = readKey(res, process.env.QBT_API_KEY_FILE)
  if (!key) {
    req.resume()
    return
  }
  const headers = { ...req.headers, authorization: `Bearer ${key}` }
  delete headers.cookie
  delete headers.host
  const target = new URL(url.pathname + url.search, qbittorrent)
  if (searchFolders && url.pathname === '/api/v2/torrents/info') {
    void listTorrents(req, res, target, headers)
    return
  }
  const forward = http.request(
    target,
    { method: req.method, headers },
    (reply) => {
      res.writeHead(reply.statusCode ?? 502, reply.headers)
      void pipeline(reply, res).catch(() => res.destroy())
    },
  )
  forward.on('error', () => upstreamFailed(res))
  res.once('close', () => {
    if (!res.writableFinished) forward.destroy()
  })
  req.pipe(forward)
}

// cross-seed 6.13.9 sends includeFiles=true only when listing search candidates.
// Its hash lookups and duplicate checks omit it and must see every torrent.
async function listTorrents(req, res, target, headers) {
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  const body = Buffer.concat(chunks)
  delete headers['content-length']
  try {
    const reply = await fetch(target, {
      method: req.method,
      headers,
      body,
      redirect: 'error',
    })
    const text = await reply.text()
    const contentType = reply.headers.get('content-type')
    if (contentType) res.setHeader('Content-Type', contentType)
    const candidates =
      new URLSearchParams(body.toString()).get('includeFiles') === 'true'
    if (!reply.ok || !candidates) {
      res.writeHead(reply.status).end(text)
      return
    }
    const torrents = JSON.parse(text).filter(({ save_path, content_path }) =>
      isWithin(content_path || save_path, searchFolders),
    )
    res.writeHead(reply.status).end(JSON.stringify(torrents))
  } catch {
    upstreamFailed(res)
  }
}

async function handleProwlarr(req, res, url, id, route) {
  req.resume()
  const key = readKey(res, process.env.PROWLARR_API_KEY_FILE)
  if (!key) return
  const target = new URL(url.pathname + url.search, prowlarr)
  target.searchParams.delete('apikey')
  const controller = new AbortController()
  res.once('close', () => controller.abort())
  try {
    const reply = await fetch(target, {
      headers: { 'X-Api-Key': key },
      redirect: 'manual',
      signal: controller.signal,
    })
    const retryAfter = reply.headers.get('retry-after')
    if (retryAfter) res.setHeader('Retry-After', retryAfter)
    if (!reply.ok) {
      const location = route === 'download' && reply.headers.get('location')
      if (location && !location.includes(key))
        res.setHeader('Location', location)
      await reply.body?.cancel()
      res.writeHead(reply.status).end()
      return
    }

    const contentType = reply.headers.get('content-type')
    if (contentType) res.setHeader('Content-Type', contentType)
    if (route === 'api') {
      // Prowlarr embeds its key in both RSS download link fields.
      const path = `/${id}/download`
      const links = new RegExp(
        `https?://[^/\\s<>"']+${path}\\?apikey=${RegExp.escape(key)}&amp;`,
        'g',
      )
      const feed = (await reply.text()).replace(links, `${shimOrigin}${path}?`)
      if (feed.includes(key)) {
        upstreamFailed(res)
        return
      }
      res.writeHead(reply.status).end(feed)
    } else if (reply.body) {
      res.writeHead(reply.status)
      await pipeline(Readable.fromWeb(reply.body), res)
    } else {
      res.writeHead(reply.status).end()
    }
  } catch {
    if (!controller.signal.aborted) upstreamFailed(res)
  }
}

http
  .createServer((req, res) => {
    if (!req.url?.startsWith('/') || !URL.canParse(req.url, shimOrigin)) {
      req.resume()
      res.writeHead(400).end()
      return
    }
    const url = new URL(req.url, shimOrigin)
    if (url.origin === shimOrigin) {
      if (req.method === 'POST' && url.pathname.startsWith('/api/v2/')) {
        handleQbittorrent(req, res, url)
        return
      }
      const torznab = /^\/([1-9]\d*)\/(api|download)$/.exec(url.pathname)
      if (req.method === 'GET' && torznab) {
        void handleProwlarr(req, res, url, torznab[1], torznab[2])
        return
      }
    }
    req.resume()
    res.writeHead(404).end()
  })
  .listen(port, loopback, () =>
    console.log(`Dependency auth shim listening on ${shimOrigin}`),
  )
