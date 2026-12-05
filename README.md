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

The package runs upstream's unmodified image, pinned by tag and manifest-list digest, for x86_64 and aarch64. Two subcontainers, `cross-seed-sub` and `qbittorrent-auth-sub`, which runs only the auth shim, use the image; every process runs as uid/gid `1000:1000` (the image's `node` user) except the `chown` oneshot:

| Process            | Command                               | Purpose                                                                                   |
| ------------------ | ------------------------------------- | ----------------------------------------------------------------------------------------- |
| `chown` (oneshot)  | `chown -R 1000:1000 /config`, as root | Gives the daemon ownership of its data directory before it starts                         |
| `qbittorrent-auth` | `node /assets/qbittorrent-auth.mjs`   | The qBittorrent auth shim on `127.0.0.1:8079`                                             |
| `primary`          | the image entrypoint with `daemon`    | `catatonit -- cross-seed daemon`, run as the container's init; starts after the other two |

**The qBittorrent auth shim.** cross-seed logs in to qBittorrent only with a username and password, and qBittorrent publishes only a Web API key for dependents. cross-seed is given `http://startos:startos@127.0.0.1:8079` as its client. The shim answers `/api/v2/auth/login` and `/api/v2/auth/logout` itself with a placeholder `SID` cookie, and forwards every other request to qBittorrent's bridge address with `Authorization: Bearer <key>`, dropping the cookie. It reads the key from `/mnt/qbittorrent/api-key` on every request. It listens on loopback only, so nothing else on the server can use it.

## Volume and Data Layout

One volume of its own, every shared volume granted to cross-seed, and each dependency's `public` volume read-only.

| Volume                   | Mount point           | Contents                                                                                                                              |
| ------------------------ | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `main`, subpath `config` | `/config`             | cross-seed's `config.js`, its SQLite database `cross-seed.db`, `torrent_cache/`, `logs/`, and `cross-seeds/` (unused while injecting) |
| `main`, root             | not mounted           | `store.json`                                                                                                                          |
| shared volumes           | `/mnt/volumes/<name>` | Every grant, read-write or read-only as granted. Link folders go in `<name>/cross-seed`                                               |
| `qbittorrent` `public`   | `/mnt/qbittorrent`    | Read-only; qBittorrent's Web API key, `api-key`                                                                                       |
| `prowlarr` `public`      | `/mnt/prowlarr`       | Read-only; Prowlarr's API key, `api-key`                                                                                              |

**The shared-volume mount point is a contract with qBittorrent.** qBittorrent mounts each of its own grants at the same `/mnt/volumes/<name>`, and cross-seed reads each torrent's save path from qBittorrent and opens the files there. Grants do not pass through a dependency, so cross-seed needs its own access to each volume. An offline volume leaves an empty read-only folder in its place and fails the Shared Volumes check.

**Link folders.** Every mounted read-write grant contributes `/mnt/volumes/<name>/cross-seed` to `linkDirs`. cross-seed creates the folder, hardlinks each matched file into `<linkDir>/<tracker>/`, and injects the torrent with that save path; a hardlink needs the source and the link inside the same mount, which is why there is one link folder per volume. Without one, cross-seed runs with `matchMode: strict` and `seasonFromEpisodes: null`, which inject without linking.

## File Models

| File               | Format | Model               | Written by                                                  |
| ------------------ | ------ | ------------------- | ----------------------------------------------------------- |
| `store.json`       | JSON   | `FileHelper.json`   | Init (`apiKey`), Reset API Key, the Prowlarr Indexers check |
| `config/config.js` | JS     | `FileHelper.string` | Every start                                                 |

| `store.json` key   | Set by                            | Meaning                                                              |
| ------------------ | --------------------------------- | -------------------------------------------------------------------- |
| `apiKey`           | Init, when missing; Reset API Key | cross-seed's own API key, 32 letters and digits                      |
| `prowlarrIndexers` | Prowlarr Indexers check           | The enabled torrent indexers last read from Prowlarr, `{ id, name }` |

**The whole configuration is the package's.** `config.js` is one line, `module.exports = JSON.parse(process.env.CROSS_SEED_CONFIG)`, rewritten on every start; the settings arrive in that environment variable, built in `main.ts`, so neither Prowlarr's nor qBittorrent's key is written to disk. A hand edit to `config.js` is overwritten on the next start, and there is no setting to hand back. What the package sets, beside upstream's defaults:

| Option                                        | Value                                                                       |
| --------------------------------------------- | --------------------------------------------------------------------------- |
| `torznab`                                     | `http://<Prowlarr bridge address>/<id>/api?apikey=<key>` per stored indexer |
| `torrentClients`                              | the auth shim                                                               |
| `useClientTorrents`                           | `true`; `torrentDir` and `dataDirs` unset                                   |
| `action`                                      | `inject`, into category `cross-seed-link`                                   |
| `linkDirs`                                    | one per read-write shared volume; `linkType: hardlink`                      |
| `matchMode`                                   | `flexible` with a link folder, else `strict`                                |
| `seasonFromEpisodes`                          | `1` with a link folder, else `null`                                         |
| `host`, `port` | unset (every IPv4 and IPv6 address), `2468` |
| `apiKey`                                      | `store.json` `apiKey`                                                       |
| `sonarr`, `radarr`, `notificationWebhookUrls` | empty                                                                       |

## Dependencies

| Dependency    | Required | Kind      | Health check | Mount                                     | Why                                                              |
| ------------- | -------- | --------- | ------------ | ----------------------------------------- | ---------------------------------------------------------------- |
| `qbittorrent` | Yes      | `running` | `primary`    | `public` at `/mnt/qbittorrent`, read-only | The client whose torrents are searched and that receives matches |
| `prowlarr`    | Yes      | `running` | `primary`    | `public` at `/mnt/prowlarr`, read-only    | The Torznab indexers                                             |

Both bridge addresses are resolved with `getBridgeAddress` from the host ids and ports the two packages export, and both API keys are watched; a change to either address or key restarts cross-seed. While either package is uninstalled its address resolves to nothing, and cross-seed runs only a failing Dependencies check.

## Network Access and Interfaces

| Interface | Type  | Port | Protocol | Purpose                                                                                                 |
| --------- | ----- | ---- | -------- | ------------------------------------------------------------------------------------------------------- |
| `api`     | `api` | 2468 | HTTP     | `/api/webhook`, `/api/announce`, `/api/job`, `/api/ping`; every route but `/api/ping` needs the API key |

The auth shim's port 8079 listens on loopback and has no interface. cross-seed reaches the trackers' download links through Prowlarr and makes no other outbound connections of its own.

## Installation and First-Run Flow

Install generates the API key. cross-seed then starts with no indexers. The Prowlarr Indexers check runs immediately, stores Prowlarr's enabled torrent indexers, and restarts cross-seed with them. On every start cross-seed validates its configuration, logs in to qBittorrent through the shim, and creates its `cross-seed` tag in qBittorrent.

## Actions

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

| Check             | Probes                                                                  | Failure means                                                                                                                                                              |
| ----------------- | ----------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| cross-seed        | `GET /api/ping` on port 2468                                            | The daemon exited or never got past startup validation. The log names the failing option; a qBittorrent login error means qBittorrent is down or its API key is unreadable |
| Prowlarr Indexers | `GET /api/v1/indexer` on Prowlarr at start and every five minutes after | Prowlarr is unreachable (cross-seed keeps the last indexer set), or it has no enabled torrent indexer. A changed set is stored and restarts cross-seed                     |
| Shared Volumes    | Shown only with at least one grant; decided at start                    | A granted volume was offline at start. Success lists the link folders, or says only exact matches are injected                                                             |
| Dependencies      | Replaces every other check while qBittorrent or Prowlarr is uninstalled | Install the named package                                                                                                                                                  |

## Backups and Restore

`sdk.Backups.ofVolumes('main')` copies the whole volume: `store.json` with the API key, the database (search history, decisions, the indexer cache), `torrent_cache/` and the logs. Shared volumes are not backed up; a restored install has no grants and must be given the volume again before it links.

## Limitations and Differences

1. Only qBittorrent on this server is a client; other clients, a `torrentDir`, and data-based matching (`dataDirs`) are not configured.
2. Indexers come only from Prowlarr; there is no way to add a Torznab URL by hand.
3. Sonarr and Radarr ID lookups and notification webhooks are not configured.
4. Downloads qBittorrent keeps on its own storage, or on a volume cross-seed can only read, are injected only on exact matches; linking needs read/write access to the volume holding them.
5. Every option is fixed by the package; the search cadence, exclusion windows and match mode follow upstream's defaults and cannot be changed.

---

## Quick Reference for AI Consumers

```yaml
package_id: cross-seed
image: crossseed/cross-seed (upstream, unmodified)
architectures: [x86_64, aarch64]
subcontainers: [cross-seed-sub, qbittorrent-auth-sub]
volumes:
  main: /config (subpath config); store.json at root
  shared: /mnt/volumes/<name>
  qbittorrent.public: /mnt/qbittorrent (read-only)
  prowlarr.public: /mnt/prowlarr (read-only)
file_models: [store.json, config/config.js]
startos_managed_env_vars:
  [CROSS_SEED_CONFIG, QBT_URL, QBT_API_KEY_FILE, SHIM_PORT]
dependencies: [qbittorrent, prowlarr]
interfaces:
  api: { type: api, port: 2468 }
actions: [view-api-key, reset-api-key]
tasks: []
health_checks: [primary, prowlarr, shared-volumes, dependencies]
```
