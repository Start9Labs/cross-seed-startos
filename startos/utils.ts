import { isWithin } from '../assets/paths.mjs'

export const apiPort = 2468
export const scopedDaemonApiPort = 2469
export const apiHostId = 'api'
// The dependency auth shim must listen only on loopback.
export const authShimPort = 8079
export const authShimAddress = `127.0.0.1:${authShimPort}`
export const qbittorrentMountpoint = '/mnt/qbittorrent'
export const prowlarrMountpoint = '/mnt/prowlarr'
export const qbittorrentKeyPath = `${qbittorrentMountpoint}/api-key`
export const prowlarrKeyPath = `${prowlarrMountpoint}/api-key`
// cross-seed's links go here on every read/write shared volume.
export const linkSubfolder = 'cross-seed'
export const runAs = '1000:1000'

/** A Prowlarr indexer cross-seed searches through Prowlarr's Torznab endpoint. */
export type ProwlarrIndexer = { id: number; name: string }

/** Enabled torrent indexers in Prowlarr, ordered by id. */
export async function fetchProwlarrIndexers(
  address: string,
  apiKey: string,
  signal?: AbortSignal,
): Promise<ProwlarrIndexer[]> {
  const res = await fetch(`http://${address}/api/v1/indexer`, {
    headers: { 'X-Api-Key': apiKey },
    redirect: 'error',
    signal: dependencyRequestSignal(signal),
  })
  if (!res.ok) throw new Error(`GET /api/v1/indexer: ${res.status}`)
  const indexers: {
    id: number
    name: string
    enable: boolean
    protocol: string
  }[] = await res.json()
  return indexers
    .filter((i) => i.enable && i.protocol === 'torrent')
    .map(({ id, name }) => ({ id, name }))
    .sort((a, b) => a.id - b.id)
}

/** cross-seed persists Torznab keys; only the shim receives Prowlarr's real key. */
export const torznabUrl = (id: number) =>
  `http://${authShimAddress}/${id}/api?apikey=startos`

function dependencyRequestSignal(signal?: AbortSignal): AbortSignal {
  const timeout = AbortSignal.timeout(10_000)
  return signal ? AbortSignal.any([signal, timeout]) : timeout
}

/** Whether the whole qBittorrent library is on mounted writable shared volumes. */
export async function qbittorrentPathsAreMounted(
  address: string,
  apiKey: string,
  writableMounts: string[],
  signal?: AbortSignal,
): Promise<boolean> {
  const res = await fetch(`http://${address}/api/v2/torrents/info`, {
    headers: { Authorization: `Bearer ${apiKey}` },
    redirect: 'error',
    signal: dependencyRequestSignal(signal),
  })
  if (!res.ok) throw new Error(`GET /api/v2/torrents/info: ${res.status}`)
  const torrents: { save_path: string; content_path: string }[] =
    await res.json()
  return torrents.every(
    ({ save_path, content_path }) =>
      isWithin(save_path, writableMounts) &&
      (!content_path || isWithin(content_path, writableMounts)),
  )
}
