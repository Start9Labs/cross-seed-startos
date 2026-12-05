# AGENTS.md

This is a StartOS service-package repository — it builds a `.s9pk` for StartOS.

Develop it inside a StartOS packaging workspace created by `start-cli s9pk init-workspace`,
which provides the packaging guide and agent context one level up. If you're reading this in a
bare clone with no workspace, the full guide is at <https://docs.start9.com/packaging>.

- Never write the Prowlarr or qBittorrent key into `config.js`; the settings travel in `CROSS_SEED_CONFIG` so neither key reaches the backed-up volume.
- Keep the shared-volume mountpoint from `qbittorrent-startos`'s `sharedVolumePath`: cross-seed opens files by the save paths qBittorrent reports.
