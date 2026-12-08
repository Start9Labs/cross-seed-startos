import http from 'node:http'
import { pipeline } from 'node:stream/promises'

export function upstreamFailed(res) {
  if (res.destroyed || res.writableEnded) return
  if (res.headersSent) res.destroy()
  else res.writeHead(502).end('Upstream request failed')
}

export function forwardHttp(res, target, { method, headers }, body) {
  const forward = http.request(target, { method, headers }, (reply) => {
    res.writeHead(reply.statusCode ?? 502, reply.headers)
    void pipeline(reply, res).catch(() => res.destroy())
  })
  forward.on('error', () => upstreamFailed(res))
  res.once('close', () => {
    if (!res.writableFinished) forward.destroy()
  })
  body.once('error', () => forward.destroy())
  body.pipe(forward)
}
