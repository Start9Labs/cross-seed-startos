export const apiPort = 2468
export const apiHostId = 'api'
// Loopback port of the qBittorrent auth shim; never bound to an interface.
export const qbittorrentShimPort = 8079
export const qbittorrentMountpoint = '/mnt/qbittorrent'
export const prowlarrMountpoint = '/mnt/prowlarr'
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
    signal,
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

export const torznabUrl = (address: string, apiKey: string, id: number) =>
  `http://${address}/${id}/api?apikey=${encodeURIComponent(apiKey)}`
