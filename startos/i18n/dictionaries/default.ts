export const DEFAULT_LANG = 'en_US'

const dict = {
  // main.ts
  'Starting cross-seed!': 0,
  Dependencies: 1,
  'qBittorrent is not installed, so cross-seed is not running.': 2,
  'Prowlarr is not installed, so cross-seed is not running.': 3,
  'Update ${dependency} to a version that shares its API key': 27,
  'cross-seed': 4,
  'cross-seed is running': 5,
  'cross-seed is not responding. Check the logs for configuration errors.': 6,
  'Prowlarr Indexers': 7,
  "Prowlarr's API key is not available yet": 8,
  'Prowlarr is unreachable; cross-seed keeps the last indexers it read': 9,
  'Searching ${names}': 10,
  'Prowlarr has no enabled torrent indexers': 11,
  'Shared Volumes': 12,
  'Not available: ${names}': 13,
  'Linking into: ${dirs}': 14,
  'Exact matches only: no writable shared volumes are mounted': 15,
  'Exact matches only: some qBittorrent save paths lack writable shared storage': 25,
  'Could not verify qBittorrent save locations': 26,

  // interfaces.ts
  API: 16,
  "cross-seed's webhook and announce API, for autobrr and torrent client scripts. Requests need the API key.": 17,

  // actions/apiKey.ts
  'API Key': 18,
  'Send it as the X-Api-Key header or the apikey query parameter on requests to the API interface.': 19,
  'View API Key': 20,
  "Show the key that cross-seed's API requires, for autobrr or a torrent client script.": 21,
  'Reset API Key': 22,
  'Replace the API key with a new random one.': 23,
  'Anything still using the old key, such as autobrr, stops working until you give it the new one. cross-seed restarts.': 24,
} as const

/**
 * Plumbing. DO NOT EDIT.
 */
export type I18nKey = keyof typeof dict
export type LangDict = Record<(typeof dict)[I18nKey], string>
export default dict
