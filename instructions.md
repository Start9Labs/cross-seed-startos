# cross-seed

## Documentation

- [Triggering searches](https://github.com/cross-seed/cross-seed/blob/master/cross-seed.org/docs/tutorials/triggering-searches.md) — the webhook calls autobrr and torrent client scripts make
- [API reference](https://github.com/cross-seed/cross-seed/blob/master/cross-seed.org/docs/reference/api.md) — every endpoint the API interface serves
- [Linking](https://github.com/cross-seed/cross-seed/blob/master/cross-seed.org/docs/tutorials/linking.md) — how cross-seed links matched files so qBittorrent can seed them
- [FAQ and troubleshooting](https://github.com/cross-seed/cross-seed/blob/master/cross-seed.org/docs/basics/faq-troubleshooting.md) — the upstream answers to common log messages

## What you get on StartOS

- cross-seed runs as a background service. It has no web page of its own. Its activity is in the service logs.
- It reads the torrents you seed in qBittorrent and looks for the same releases on your enabled torrent indexers in Prowlarr. Linked matches go into the `cross-seed-link` category; exact matches added without links keep the original category and save location.
- It checks your indexers' RSS feeds every 30 minutes and looks for matches once a day. Scheduled searches normally skip torrents already searched in the last three days or first seen by cross-seed more than two weeks ago.
- The **API** interface accepts webhook and announce requests from tools such as autobrr.

## Getting set up

1. Install and set up qBittorrent and Prowlarr first. cross-seed doesn't run without both.
2. In Prowlarr, add the trackers you're a member of as indexers. cross-seed searches every enabled torrent indexer. It notices indexers you add or remove within five minutes and restarts to use them.
3. To enable linking, keep your qBittorrent library on shared volumes that support hardlinks. Give both services **read/write** access to each of those volumes. cross-seed puts links in a `cross-seed` folder on each volume and can match files that another tracker names differently.

If any of the library is on qBittorrent's private storage, a read-only grant, or an unmounted volume, cross-seed adds only exact matches across the library. The **Shared Volumes** check reports the active mode when you have grants. cross-seed checks qBittorrent's save locations at startup and every five minutes; a mode change restarts it.

## Using cross-seed

### Actions

- **Cross-seed Folders** limits cross-seed to torrents stored in folders you choose on shared volumes, such as `qbittorrent/movies`. cross-seed then ignores the rest of qBittorrent's library. Read-only access to a volume is enough to limit to its folders; cross-seed only needs read/write access where it should link. Leave the list empty to search everything.
- **View API Key** shows the key the API interface requires. Give it to autobrr or a torrent client script, either as the `X-Api-Key` header or as `?apikey=` on the URL.
- **Reset API Key** replaces the key. Anything using the old key stops working until you give it the new one.

### Searching right away

To search a release as soon as it finishes downloading, have your client or autobrr call the API interface's `/api/webhook` endpoint, as described in _Triggering searches_. The **API** interface on this service gives the address to use.
