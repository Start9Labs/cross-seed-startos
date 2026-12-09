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

  // actions/searchFolders.ts, search-folders check
  'Cross-seed Folders': 28,
  'Limit scheduled searches, RSS and announce matching to chosen folders. Explicit webhook paths are not limited. Changing the folders restarts cross-seed.': 29,
  Folders: 30,
  "cross-seed scans these folders and searches for the releases in them instead of qBittorrent's torrents. Each item directly inside a folder should be one release. Leave the list empty to search every torrent in qBittorrent.": 31,
  'Shared Volume': 32,
  'A shared volume cross-seed has access to. Read-only access is enough; give cross-seed access under Shared Volumes in StartOS.': 33,
  'cross-seed has no access to a shared volume yet. Give it access under Shared Volumes in StartOS, then run this action again.': 34,
  Subfolder: 35,
  'Folder on the shared volume, such as qbittorrent/movies. Leave empty for the whole volume.': 36,
  'cross-seed has no access to a chosen shared volume': 37,
  'Unavailable volume': 48,
  '${count} chosen folders cannot be read and are skipped; check them or run Cross-seed Folders': 38,
  'Searching only: ${folders}': 39,
  'Exact matches only: chosen folders need writable volumes and must not overlap link folders': 40,
  'None of the chosen folders can be read, so cross-seed is not running. Check the folders and their volumes, or run Cross-seed Folders.': 41,
  'Could not check the chosen folders': 47,
  'Linking is off; exact matches only': 42,
  'Enable Linking': 43,
  'Disable Linking': 44,
  'Let cross-seed hardlink matched files into a cross-seed folder on each shared volume it has read/write access to, so it can add matches whose file names differ. Without linking, cross-seed only reads your files and adds exact matches. Changing it restarts cross-seed.': 45,
  'cross-seed can write hardlinks on writable shared volumes, including at the save paths of existing matches.': 46,
} as const

/**
 * Plumbing. DO NOT EDIT.
 */
export type I18nKey = keyof typeof dict
export type LangDict = Record<(typeof dict)[I18nKey], string>
export default dict
