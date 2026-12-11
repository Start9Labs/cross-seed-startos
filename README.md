<p align="center">
  <img src="icon.svg" alt="cross-seed Logo" width="21%" />
</p>

# cross-seed on StartOS

> Everything not listed in this document should behave the same as upstream cross-seed.
> If a feature, setting, or behavior is not mentioned here, the upstream
> documentation is accurate and fully applicable — see the Documentation section of
> `instructions.md` for links.

[cross-seed](https://github.com/cross-seed/cross-seed) searches Torznab indexers for releases you already seed and injects the matches into your torrent client. This package runs its daemon against qBittorrent and Prowlarr on the same server, owns its whole configuration, and links matches inside the shared volumes qBittorrent saves to.

## Table of Contents

- [Image and Container Runtime](#image-and-container-runtime)
- [Volume and Data Layout](#volume-and-data-layout)
- [File Models](#file-models)
- [Dependencies](#dependencies)
- [Network Access and Interfaces](#network-access-and-interfaces)
- [Installation and First-Run Flow](#installation-and-first-run-flow)
- [Actions](#actions)
- [Tasks](#tasks)
- [Health Checks](#health-checks)
- [Backups and Restore](#backups-and-restore)
- [Limitations and Differences](#limitations-and-differences)
- [Quick Reference for AI Consumers](#quick-reference-for-ai-consumers)

## Image and Container Runtime

The package runs upstream's unmodified image, pinned by tag and manifest-list digest, for x86_64 and aarch64. The primary daemon and the dependency auth shim use the image. They run in separate subcontainers, `cross-seed-sub` and `dependency-auth-sub`, as uid/gid `1000:1000` (the image's `node` user), except the `chown` oneshot:

| Process           | Command                                      | Purpose                                                                 |
| ----------------- | -------------------------------------------- | ----------------------------------------------------------------------- |
| `chown` (oneshot) | `chown -R 1000:1000 /config`, as root        | Gives the daemon ownership of its data directory before it starts       |
| `dependency-auth` | `node /assets/dependency-auth.mjs`           | The dependency auth shim on `127.0.0.1:8079`                            |
| `primary`         | the image entrypoint with `daemon`           | `catatonit -- cross-seed daemon`, run as the container's init           |

**Dependency auth shim.** The shim listens only on the package's loopback. It reads dependency keys from their read-only mounts on each request.

- **qBittorrent:** cross-seed requires a username and password, so the shim answers login and logout with a placeholder `SID` cookie. It forwards other Web API calls to qBittorrent with `Authorization: Bearer <key>`.
- **Prowlarr:** cross-seed stores Torznab credentials in its SQLite database. The shim accepts local Torznab API and download requests, inserts Prowlarr's key as `X-Api-Key` upstream, and rewrites the download links in feeds back to loopback without that key.

## Volume and Data Layout

One volume of its own, every shared volume granted to cross-seed, and each dependency's `public` volume read-only.

| Volume                   | Mount point           | Contents                                                                                                                              |
| ------------------------ | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `main`, subpath `config` | `/config`             | cross-seed's `config.js`, its SQLite database `cross-seed.db`, `torrent_cache/`, `logs/`, and `cross-seeds/` (unused while injecting) |
| `main`, root             | not mounted           | `store.json`                                                                                                                          |
| shared volumes           | `/mnt/volumes/<name>` | Mountable grants; read-only unless linking is enabled and the grant allows writes. Link folders go in `<name>/cross-seed`             |
| `qbittorrent` `public`   | `/mnt/qbittorrent`    | Read-only; qBittorrent's Web API key, `api-key`                                                                                       |
| `prowlarr` `public`      | `/mnt/prowlarr`       | Read-only; Prowlarr's API key, `api-key`                                                                                              |

**The shared-volume mount point is a contract with qBittorrent.** qBittorrent mounts each of its own grants at the same `/mnt/volumes/<name>`, and cross-seed reads each torrent's save path from qBittorrent and opens the files there. Grants do not pass through a dependency, so cross-seed needs its own access to each volume. Unavailable volumes are not mounted or used for folder matching.

**Search source.** With no Cross-seed Folders chosen, cross-seed searches qBittorrent's torrents (`useClientTorrents: true`). With folders chosen, it searches the releases it finds in those folders instead (`dataDirs`, `useClientTorrents: false`): cross-seed's own data-based matching, which reads files by name and size up to the Folder Depth in Search Settings and expects one release per item. Folder Depth defaults to 3, not upstream's 2: a chosen volume usually holds category folders, so a release's files sit three levels down (`Movies/<release>/<file>`). cross-seed uses only directories it can read on mounted grants. When none is left, cross-seed does not start and only the Cross-seed Folders check runs. While a selected volume is mounted, the check retries every 30 seconds when failing and every five minutes otherwise. Grant changes or a change to which folders are readable restart cross-seed without changing the stored selection.

**Discovery and filters.** Folder Depth limits the candidate paths found in a scan, not the contents of a directory already selected as a candidate. The scanner does not consider standalone non-video files as candidates. Among the paths it does find, `filterByContent` can skip Radarr- or Sonarr-style `Title (Year)` folders, items whose non-video share exceeds Size Tolerance, and single episodes. The content toggles control the latter two filters. A video file inside a skipped library folder can still be a candidate if Folder Depth reaches it.

**Search diagnostics.** Detailed Logs in Search Settings adds `--verbose` to the daemon command. It shows content filter and candidate rejection reasons in the service logs, not paths omitted during discovery. It defaults to off: upstream debug messages can include private tracker download links. Disabling it stops forwarding debug messages to the service logs; it does not remove existing entries or change cross-seed's log files.

**Link folders.** Until Enable Linking turns linking on, cross-seed mounts shared volumes read-only even when it has a writable grant. It injects only exact matches at the original save paths (`matchMode: strict`). With linking on, cross-seed needs linkable sources for every search candidate: every qBittorrent save path, or every chosen folder, must be on a mounted read/write grant. Chosen folders and link folders must not overlap in either direction. When that holds, each writable mount contributes a `/mnt/volumes/<name>/cross-seed` link folder. cross-seed hardlinks matched files into `<linkDir>/<tracker>/` and injects using that save path. Those mounts must support hardlinks. Otherwise links stay off for the whole library. Without folders, the package re-checks the library at startup and every five minutes (every 30 seconds while the check fails) and restarts when the mode changes.

## File Models

| File               | Format | Model               | Written by                                               |
| ------------------ | ------ | ------------------- | -------------------------------------------------------- |
| `store.json`       | JSON   | `FileHelper.json`   | Init, configuration actions, the Prowlarr Indexers check |
| `config/config.js` | JS     | `FileHelper.string` | Every start                                              |

| `store.json` key   | Set by                            | Meaning                                                                            |
| ------------------ | --------------------------------- | ---------------------------------------------------------------------------------- |
| `apiKey`           | Init, when missing; Reset API Key | cross-seed's own API key, 32 letters and digits                                    |
| `prowlarrIndexers` | Prowlarr Indexers check           | The enabled torrent indexers last read from Prowlarr, `{ id, name }`               |
| `searchFolders`    | Cross-seed Folders                | `{ volumeId, subfolder }` per chosen folder; empty searches qBittorrent's torrents |
| `linking`          | Enable / Disable Linking          | Whether cross-seed may link into writable shared volumes; off by default           |
| `searchSettings`   | Search Settings                   | Scheduling, search, matching and detailed logging options                          |

**The whole configuration is the package's.** `config.js` is one line, `module.exports = JSON.parse(process.env.CROSS_SEED_CONFIG)`, rewritten on every start. The environment variable is built in `main.ts` and points at the loopback shim with placeholder credentials. cross-seed never receives either dependency's API key. A hand edit to `config.js` is overwritten on the next start. What the package sets, beside upstream's defaults:

| Option                                                                                                                                                                                                              | Value                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `torznab`                                                                                                                                                                                                           | `http://127.0.0.1:8079/<id>/api?apikey=startos` per stored indexer                                                                          |
| `torrentClients`                                                                                                                                                                                                    | the auth shim                                                                                                                               |
| `useClientTorrents`, `dataDirs`                                                                                                                                                                                     | `true` and none; with folders chosen, `false` and the chosen folders. `torrentDir` unset                                                    |
| `action`                                                                                                                                                                                                            | `inject`; linked matches use the `cross-seed-link` category                                                                                 |
| `linkDirs`                                                                                                                                                                                                          | one per writable mount while linking is enabled and possible; `linkType: hardlink`                                                          |
| `matchMode`, `seasonFromEpisodes`                                                                                                                                                                                   | `strict` and none without a link folder; with one, Search Settings' match mode and season-pack share                                        |
| `searchCadence`, `excludeRecentSearch`, `excludeOlder`, `rssCadence`, `includeSingleEpisodes`, `includeNonVideos`, `fuzzySizeThreshold`, `searchLimit`, `delay`, `maxDataDepth`, `duplicateCategories`, `blockList` | Search Settings; defaults are upstream's (1 day, 3 days, 14 days, 30 minutes, off, off, 2%, 400, 30 s, off, empty), except `maxDataDepth` 3 |
| `host`, `port`                                                                                                                                                                                                      | unset (every IPv4 and IPv6 address), `2468`                                                                                                 |
| `apiKey`                                                                                                                                                                                                            | `store.json` `apiKey`                                                                                                                       |
| `sonarr`, `radarr`, `notificationWebhookUrls`                                                                                                                                                                       | empty                                                                                                                                       |

## Dependencies

| Dependency    | Required | Kind      | Health check | Mount                                     | Why                                                              |
| ------------- | -------- | --------- | ------------ | ----------------------------------------- | ---------------------------------------------------------------- |
| `qbittorrent` | Yes      | `running` | `primary`    | `public` at `/mnt/qbittorrent`, read-only | The client whose torrents are searched and that receives matches |
| `prowlarr`    | Yes      | `running` | `primary`    | `public` at `/mnt/prowlarr`, read-only    | The Torznab indexers                                             |

Both bridge addresses are resolved with `getBridgeAddress` from the host IDs and ports the two packages export. Address changes and Prowlarr key changes restart cross-seed. The shim picks up qBittorrent key changes on its next request. If a dependency is missing or too old to publish its credentials, cross-seed runs only a failing Dependencies check.

## Network Access and Interfaces

| Interface | Type  | Port | Protocol | Purpose                                                                                                 |
| --------- | ----- | ---- | -------- | ------------------------------------------------------------------------------------------------------- |
| `api`     | `api` | 2468 | HTTP     | `/api/webhook`, `/api/announce`, `/api/job`, `/api/ping`; every route but `/api/ping` needs the API key |

The auth shim's port 8079 listens on loopback and has no interface. It requests Torznab feeds and downloads through Prowlarr's bridge address. cross-seed follows tracker redirects that Prowlarr returns.

Cross-seed Folders scopes cross-seed's own searching: scheduled searches, RSS and announce matching. A webhook request that names a `path` is an explicit, API-key-authenticated request and searches that path wherever it is; with folders chosen, an `infoHash` webhook finds nothing, since qBittorrent's torrents are not indexed.

## Installation and First-Run Flow

Install generates the API key. cross-seed then starts with no indexers. The Prowlarr Indexers check runs immediately, stores Prowlarr's enabled torrent indexers, and restarts cross-seed with them. On every start cross-seed validates its configuration, logs in to qBittorrent through the shim, and creates its `cross-seed` tag in qBittorrent.

## Actions

### Search Settings

- **When:** to change what cross-seed searches for, how often, and how strictly it matches.
- **Changes:** `store.json` `searchSettings`, which restarts cross-seed. With scheduled search on, Re-search After must be at least 3× the Search Interval, and the age limit must be 2–5× Re-search After. Season packs below 100% need Partial matching. The pinned image validates nonempty block lists before saving, in a temporary subcontainer without data mounts. Invalid entries leave the saved settings unchanged. Match mode and season packs apply only while linking is in effect; without linking cross-seed stays on `strict`.
- **Repeat safety:** replaces all the settings each time.

### Cross-seed Folders

- **When:** to keep cross-seed to part of your files, such as one media folder.
- **Changes:** `store.json` `searchFolders`, which restarts cross-seed. Each folder is a granted shared volume, stored by its ID, plus an optional subfolder; it resolves to `/mnt/volumes/<name>/<subfolder>`, so a volume rename follows. An empty list removes the limit.
- **Effect:** cross-seed's scheduled searches, RSS and announce matching use releases from the readable selected folders instead of qBittorrent's torrents. Read-only access is enough. Explicit webhook paths are not limited by this action.
- **Repeat safety:** replaces the whole list each time.

### Enable Linking / Disable Linking

- **When:** to let cross-seed add matches whose file names differ from yours, which needs hardlinks.
- **Changes:** `store.json` `linking`, which restarts cross-seed. While enabled and possible (see Link folders), cross-seed creates `cross-seed` folders and hardlinks on writable grants. Upstream can also link missing files into the existing save path of a matching torrent.
- **Repeat safety:** toggles. Disabling leaves existing links and the torrents seeding from them in place.

### View API Key

- **When:** to configure autobrr or a client script.
- **Changes:** nothing.
- **Outputs:** the API key.

### Reset API Key

- **When:** the key leaked.
- **Changes:** `store.json` `apiKey`, which restarts cross-seed with the new key.
- **Repeat safety:** each run makes a new key; anything holding the old one gets `401` until updated.
- **Outputs:** the new API key.

## Tasks

None. Nothing holds cross-seed on a prompt.

## Health Checks

| Check              | Probes                                                                                                 | Failure means                                                                                                                                                              |
| ------------------ | ------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| cross-seed         | `GET /api/ping` on port 2468                                                                           | The daemon exited or never got past startup validation. The log names the failing option; a qBittorrent login error means qBittorrent is down or its API key is unreadable |
| Prowlarr Indexers  | `GET /api/v1/indexer` on Prowlarr at start, then every five minutes, or every 30 seconds while failing | Prowlarr is unreachable (cross-seed keeps the last indexer set), or it has no enabled torrent indexer. A changed set is stored and restarts cross-seed                     |
| Cross-seed Folders | Checks selected folders as the daemon user                                                             | Some selected folders cannot be read and are skipped. With none left, cross-seed waits for a readable folder. Success lists the active folders                             |
| Shared Volumes     | Mounted grants and qBittorrent save paths; disabled without grants                                     | A granted volume could not be mounted or qBittorrent's save locations could not be checked. Success lists link folders or reports exact-only mode                          |
| Dependencies       | Resolves qBittorrent and Prowlarr and checks for their `public` volumes                                | Install or update the named package                                                                                                                                        |

## Backups and Restore

`sdk.Backups.ofVolumes('main')` copies the whole volume: `store.json` with the API key, the database (search history, decisions, the indexer cache), `torrent_cache/` and the logs. Shared volumes are not backed up; a restored install has no grants and must be given the volume again before it links.

## Limitations and Differences

1. Only qBittorrent on this server is a client; other clients and a `torrentDir` are not configured. Data-based matching (`dataDirs`) is used only for Cross-seed Folders, and then replaces qBittorrent's torrents as the search source.
2. Indexers come only from Prowlarr; there is no way to add a Torznab URL by hand.
3. Sonarr and Radarr ID lookups and notification webhooks are not configured.
4. Linking is off by default. With it on, a library spanning linkable and non-linkable storage still uses exact-only mode for everything; cross-seed does not mix linked and unlinked injection.
5. Search Settings covers the search, matching and content options. Client, indexer, path and API options stay package-managed.
6. When searching qBittorrent's torrents, cross-seed skips each torrent's own trackers. Cross-seed Folders can find torrents for files that are no longer in qBittorrent. With linking off, exact matches use the files' current location.
7. Upstream 6.13.9 cannot inject matches into an empty qBittorrent library. The upstream fix (#1237) is on `master` only; a 6.x backport is requested in cross-seed/cross-seed#1288.

---

## Quick Reference for AI Consumers

```yaml
package_id: cross-seed
image: crossseed/cross-seed (upstream, unmodified)
architectures: [x86_64, aarch64]
subcontainers: [cross-seed-sub, dependency-auth-sub]
volumes:
  main: /config (subpath config); store.json at root
  shared: /mnt/volumes/<name>
  qbittorrent.public: /mnt/qbittorrent (read-only)
  prowlarr.public: /mnt/prowlarr (read-only)
file_models: [store.json, config/config.js]
startos_managed_env_vars:
  [
    CROSS_SEED_CONFIG,
    QBT_URL,
    QBT_API_KEY_FILE,
    PROWLARR_URL,
    PROWLARR_API_KEY_FILE,
    SHIM_PORT,
  ]
dependencies: [qbittorrent, prowlarr]
interfaces:
  api: { type: api, port: 2468 }
actions: [search-settings, search-folders, linking, view-api-key, reset-api-key]
tasks: []
health_checks: [primary, prowlarr, search-folders, shared-volumes, dependencies]
```
