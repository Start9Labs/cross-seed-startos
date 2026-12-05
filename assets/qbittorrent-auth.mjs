// Gives cross-seed, which logs in only with a password, qBittorrent's Web API key.
// Answers login and logout itself; forwards every other request with the key as a Bearer token.
import { readFileSync } from 'node:fs'
import http from 'node:http'

const upstream = new URL(process.env.QBT_URL)
const keyFile = process.env.QBT_API_KEY_FILE
const port = Number(process.env.SHIM_PORT)

http
  .createServer((req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname
    if (path === '/api/v2/auth/login' || path === '/api/v2/auth/logout') {
      req.resume()
      res.writeHead(200, {
        'Content-Type': 'text/plain',
        'Set-Cookie': 'SID=startos; HttpOnly; path=/',
      })
      res.end('Ok.')
      return
    }
    let key
    try {
      key = readFileSync(keyFile, 'utf8').trim()
    } catch (e) {
      res
        .writeHead(503)
        .end(`qBittorrent's API key is unavailable: ${e.message}`)
      return
    }
    const headers = { ...req.headers, authorization: `Bearer ${key}` }
    delete headers.cookie
    delete headers.host
    const forward = http.request(
      {
        protocol: upstream.protocol,
        hostname: upstream.hostname.replace(/^\[|\]$/g, ''),
        port: upstream.port,
        method: req.method,
        path: req.url,
        headers,
      },
      (reply) => {
        res.writeHead(reply.statusCode ?? 502, reply.headers)
        reply.pipe(res)
      },
    )
    forward.on('error', (e) => {
      if (!res.headersSent) res.writeHead(502)
      res.end(`qBittorrent is unreachable: ${e.message}`)
    })
    req.pipe(forward)
  })
  .listen(port, '127.0.0.1', () =>
    console.log(`qBittorrent auth shim listening on 127.0.0.1:${port}`),
  )
