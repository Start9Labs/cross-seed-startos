import http from 'node:http'
import { posix } from 'node:path'
import { parse } from 'node:querystring'
import { Readable } from 'node:stream'
import { text } from 'node:stream/consumers'
import { isWithin } from './paths.mjs'
import { forwardHttp, upstreamFailed } from './proxy-http.mjs'

const upstream = new URL(process.env.CROSS_SEED_URL)
const port = Number(process.env.API_PORT)
const folders = JSON.parse(process.env.SEARCH_FOLDERS)

function parseWebhook(body) {
  try {
    return JSON.parse(body)
  } catch {
    return parse(body)
  }
}

async function forwardWebhook(req, res, target, headers) {
  try {
    const status = new URL('/api/status', target)
    status.search = target.search
    const key = headers['x-api-key']
    const authorization = await fetch(status, {
      headers: typeof key === 'string' ? { 'X-Api-Key': key } : {},
      redirect: 'error',
      signal: AbortSignal.timeout(5_000),
    })
    if (!authorization.ok) {
      req.resume()
      res.writeHead(authorization.status).end(await authorization.text())
      return
    }
    await authorization.body?.cancel()

    const payload = parseWebhook(await text(req))
    const path =
      typeof payload?.path === 'string' && posix.normalize(payload.path)
    if (!path || !isWithin(path, folders)) {
      res
        .writeHead(400)
        .end('Send an absolute path in a chosen Cross-seed Folder.')
      return
    }
    const body = Buffer.from(JSON.stringify({ ...payload, path }))
    delete headers['transfer-encoding']
    delete headers['content-encoding']
    headers['content-type'] = 'application/json'
    headers['content-length'] = String(body.length)
    forwardHttp(
      res,
      target,
      { method: req.method, headers },
      Readable.from([body]),
    )
  } catch {
    req.resume()
    upstreamFailed(res)
  }
}

http
  .createServer((req, res) => {
    if (!req.url?.startsWith('/') || !URL.canParse(req.url, upstream)) {
      req.resume()
      res.writeHead(400).end()
      return
    }
    const target = new URL(req.url, upstream)
    if (target.origin !== upstream.origin) {
      req.resume()
      res.writeHead(400).end()
      return
    }
    const headers = { ...req.headers }
    delete headers.host
    if (req.method === 'POST' && target.pathname === '/api/webhook') {
      void forwardWebhook(req, res, target, headers)
      return
    }
    forwardHttp(res, target, { method: req.method, headers }, req)
  })
  .listen(port, '::')
