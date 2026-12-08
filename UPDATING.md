# Updating the upstream version

Upstream is cross-seed's official Docker image, `crossseed/cross-seed`, pinned by release tag and manifest-list digest.

## Determining the upstream version

```bash
gh release list -R cross-seed/cross-seed --exclude-pre-releases --limit 1
```

The image tag is the release without its `v`. Prereleases (`v7.0.0-N`) are not packaged.

## Applying the bump

1. Read the digest of the new tag's index and confirm both platforms:

   ```bash
   docker buildx imagetools inspect crossseed/cross-seed:<version>
   ```

2. Set `dockerVersion` in `startos/manifest/index.ts` to `<version>@sha256:<index digest>`.
3. Diff `src/configSchema.ts` and `src/config.template.cjs` between the old and new tags. `main.ts` builds the whole config, so a new required option or a changed default lands there.
4. Check that cross-seed still sends `includeFiles=true` only when listing search candidates (`getClientSearchees` in `src/clients/QBittorrent.ts`). The auth shim's Cross-seed Folders filter depends on it.
