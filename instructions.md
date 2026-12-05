# cross-seed

## Documentation

- [Triggering searches](https://github.com/cross-seed/cross-seed/blob/master/cross-seed.org/docs/tutorials/triggering-searches.md) — the webhook calls autobrr and torrent client scripts make
- [API reference](https://github.com/cross-seed/cross-seed/blob/master/cross-seed.org/docs/reference/api.md) — every endpoint the API interface serves
- [Linking](https://github.com/cross-seed/cross-seed/blob/master/cross-seed.org/docs/tutorials/linking.md) — how cross-seed links matched files so qBittorrent can seed them
- [FAQ and troubleshooting](https://github.com/cross-seed/cross-seed/blob/master/cross-seed.org/docs/basics/faq-troubleshooting.md) — the upstream answers to common log messages

## What you get on StartOS

- cross-seed runs as a background service. It has no web page of its own. Its activity is in the service logs.
- It reads the torrents you seed in qBittorrent and searches every enabled torrent indexer in Prowlarr for the same releases. It adds each match it finds to qBittorrent, in the `cross-seed-link` category, already pointing at the files you have.
- It checks your indexers' RSS feeds every 30 minutes and searches your whole library once a day. Torrents are searched again at most every three days, and torrents added in the last two weeks are skipped.
- The **API** interface accepts webhook and announce requests from tools such as autobrr.

## Getting set up

1. Install and set up qBittorrent and Prowlarr first. cross-seed doesn't run without both.
2. In Prowlarr, add the trackers you're a member of as indexers. cross-seed searches every enabled torrent indexer. It notices indexers you add or remove within five minutes and restarts to use them.
3. Give cross-seed **read/write** access to the same shared volume that qBittorrent saves downloads to. cross-seed then mounts the volume at the same `/mnt/volumes/<volume name>` path as qBittorrent. It keeps its links in a `cross-seed` folder on that volume and finds matches even when the other tracker names the files differently.

Without read/write access to a shared volume, cross-seed adds only exact matches. That includes downloads qBittorrent keeps on its own storage.

## Using cross-seed

### Actions

- **View API Key** shows the key the API interface requires. Give it to autobrr or a torrent client script, either as the `X-Api-Key` header or as `?apikey=` on the URL.
- **Reset API Key** replaces the key. Anything using the old key stops working until you give it the new one.

### Searching right away

To search a release as soon as it finishes downloading, have your client or autobrr call the API interface's `/api/webhook` endpoint, as described in _Triggering searches_. The **API** interface on this service gives the address to use.
