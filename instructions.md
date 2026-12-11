# cross-seed

## Documentation

- [Triggering searches](https://github.com/cross-seed/cross-seed/blob/master/cross-seed.org/docs/tutorials/triggering-searches.md) — the webhook calls autobrr and torrent client scripts make
- [API reference](https://github.com/cross-seed/cross-seed/blob/master/cross-seed.org/docs/reference/api.md) — every endpoint the API interface serves
- [Linking](https://github.com/cross-seed/cross-seed/blob/master/cross-seed.org/docs/tutorials/linking.md) — how cross-seed links matched files so qBittorrent can seed them
- [FAQ and troubleshooting](https://github.com/cross-seed/cross-seed/blob/master/cross-seed.org/docs/basics/faq-troubleshooting.md) — the upstream answers to common log messages

## What you get on StartOS

- cross-seed runs as a background service. It has no web page of its own. Its activity is in the service logs.
- It reads the torrents you seed in qBittorrent and looks for the same releases on your enabled torrent indexers in Prowlarr. Linked matches go into the `cross-seed-link` category; exact matches added without links keep the original save location.
- By default it checks your indexers' RSS feeds every 30 minutes and looks for matches once a day. Scheduled searches skip torrents already searched in the last three days or first seen by cross-seed more than two weeks ago. Change these defaults in **Search Settings**.
- The **API** interface accepts webhook and announce requests from tools such as autobrr.

## Getting set up

1. Install and set up qBittorrent and Prowlarr first. cross-seed doesn't run without both.
2. In Prowlarr, add the trackers you're a member of as indexers. cross-seed searches every enabled torrent indexer. It notices indexers you add or remove within five minutes and restarts to use them.
3. Give cross-seed access to the shared volumes qBittorrent saves to. Read-only access is enough: by default cross-seed only reads your files and adds exact matches.

To also add matches whose file names differ, run **Enable Linking** and give cross-seed **read/write** access to those volumes. New linked matches go into a `cross-seed` folder on each volume. An existing match can receive links at its current save path. Linking stays off if any search source is not on a writable grant or if a chosen folder overlaps a link folder. The **Shared Volumes** check says why.

When searching qBittorrent's torrents, cross-seed looks for the _same_ release on a _different_ tracker. If you removed torrents from qBittorrent but kept their files, select the folders where those files are now in **Cross-seed Folders**. qBittorrent needs access to the same shared volume. With linking off, cross-seed adds exact matches at the files' current location.

cross-seed 6.13.9 cannot add a match while qBittorrent's torrent list is empty.

## Using cross-seed

### Actions

- **Search Settings** chooses what cross-seed searches for (single episodes and non-video torrents are off by default), how often it searches and reads RSS, how far back it looks, and how strictly it matches.
- **Cross-seed Folders** limits cross-seed to folders you choose on shared volumes, such as `qbittorrent/movies`. cross-seed then scans those folders and searches for the releases in them instead of every torrent in qBittorrent. Keep one release per item in each folder. Leave the list empty to search all of qBittorrent's torrents.
- **Enable Linking / Disable Linking** lets cross-seed create hardlinks so it can add matches whose file names differ. It is off by default.
- **View API Key** shows the key the API interface requires. Give it to autobrr or a torrent client script, either as the `X-Api-Key` header or as `?apikey=` on the URL.
- **Reset API Key** replaces the key. Anything using the old key stops working until you give it the new one.

### When cross-seed skips your files

With **Cross-seed Folders** chosen, check these settings if a release isn't found:

- **Folder Depth** limits which paths become candidates in a scan (3 levels by default). With `media` chosen, `media/Movies/<release>/<file>` can be searched on its own; `media/Movies/2020/<release>/<file>` cannot. Choose folders closer to your releases, such as `media/Movies` and `media/TV`.
- **Radarr or Sonarr library folders** named `Title (Year)` can be skipped. The video files inside can still be considered if Folder Depth reaches them.
- **Include Non-Video Torrents** lets cross-seed consider releases such as music, books and software. Keep these in their own release folders: standalone non-video files aren't candidates.
- **Include Single Episodes** lets searches consider individual TV episodes.

With linking off, keep the files and relative paths recorded in the original torrent. Moving an intact release folder is fine.

For filter and rejection reasons, turn on **Detailed Logs** in **Search Settings**. The logs do not list paths omitted by discovery. Detailed logs can contain private tracker download links. Turn them off after troubleshooting and review the logs before sharing them.

### Searching right away

To search a release as soon as it finishes downloading, use the **API** interface's `/api/webhook` endpoint as described in _Triggering searches_. With **Cross-seed Folders** chosen, send the release's `path`; cross-seed no longer indexes qBittorrent's torrents, so an `infoHash` finds nothing. An explicit webhook `path` can be outside the chosen folders.
