import { posix } from 'node:path'
import type { SearchSettings } from './fileModels/store.json'
import { i18n } from './i18n'

export const apiPort = 2468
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

/** Whether the path is one of the roots or inside one. */
export function isWithin(path: string, roots: readonly string[]): boolean {
  const normalized = posix.normalize(path).replace(/(.)\/$/, '$1')
  return roots.some(
    (root) => normalized === root || normalized.startsWith(`${root}/`),
  )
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

/** The first upstream rule the settings break, or null. */
export function searchSettingsError(s: SearchSettings): string | null {
  if (s.searchDays !== null) {
    if (s.researchDays < 3 * s.searchDays)
      return i18n(
        'Re-search After must be at least 3 times the Search Interval',
      )
    if (s.maxAgeDays < 2 * s.researchDays || s.maxAgeDays > 5 * s.researchDays)
      return i18n(
        'Only Search Torrents Added Within must be 2 to 5 times Re-search After',
      )
  }
  if (
    s.seasonFromEpisodesPercent !== null &&
    s.seasonFromEpisodesPercent < 100 &&
    s.linkedMatchMode !== 'partial'
  )
    return i18n('Season Packs From Episodes below 100% needs Partial matching')
  return null
}

/** cross-seed options the Search Settings action owns. */
export function searchConfig(s: SearchSettings, linking: boolean) {
  const days = (n: number | null) => (n === null ? null : `${n} days`)
  return {
    // Flexible and partial matching and season packs from episodes need a link folder.
    matchMode: linking ? s.linkedMatchMode : 'strict',
    seasonFromEpisodes:
      linking && s.seasonFromEpisodesPercent !== null
        ? s.seasonFromEpisodesPercent / 100
        : null,
    includeSingleEpisodes: s.includeSingleEpisodes,
    includeNonVideos: s.includeNonVideos,
    fuzzySizeThreshold: s.fuzzySizePercent / 100,
    excludeOlder: days(s.maxAgeDays),
    excludeRecentSearch: days(s.researchDays),
    searchCadence: days(s.searchDays),
    rssCadence: s.rssMinutes === null ? null : `${s.rssMinutes} minutes`,
    searchLimit: s.searchLimit,
    delay: s.delaySeconds,
    duplicateCategories: s.duplicateCategories,
    blockList: s.blockList,
    maxDataDepth: s.maxDataDepth,
  }
}
