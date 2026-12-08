import { posix } from 'node:path'
import { FileHelper } from '@start9labs/start-sdk'
import { isWithin } from '../assets/paths.mjs'
import { manifest as prowlarrManifest } from 'prowlarr-startos/startos/manifest'
import {
  uiHostId as prowlarrHostId,
  uiPort as prowlarrPort,
} from 'prowlarr-startos/startos/utils'
import { manifest as qbittorrentManifest } from 'qbittorrent-startos/startos/manifest'
import {
  uiHostId as qbittorrentHostId,
  uiPort as qbittorrentPort,
  sharedVolumePath,
} from 'qbittorrent-startos/startos/utils'
import { configJs, configJsContents } from './fileModels/config.js'
import { storeJson } from './fileModels/store.json'
import { i18n } from './i18n'
import { sdk } from './sdk'
import {
  apiPort,
  authShimAddress,
  authShimPort,
  fetchProwlarrIndexers,
  linkSubfolder,
  prowlarrKeyPath,
  prowlarrMountpoint,
  qbittorrentKeyPath,
  qbittorrentMountpoint,
  qbittorrentPathsAreMounted,
  runAs,
  scopedDaemonApiPort,
  torznabUrl,
} from './utils'

const pollDependency = sdk.trigger.statusTrigger(5 * 60_000, {
  starting: 0,
  failure: 30_000,
})

export const main = sdk.setupMain(async ({ effects }) => {
  console.info(i18n('Starting cross-seed!'))

  const store = await storeJson
    .read((s) => ({
      apiKey: s.apiKey,
      prowlarrIndexers: s.prowlarrIndexers,
      searchFolders: s.searchFolders,
      linking: s.linking,
    }))
    .const(effects)
  if (!store?.apiKey) throw new Error('store.json has no API key')

  await configJs.write(effects, configJsContents)

  const qbittorrentAddress = await sdk.host
    .getBridgeAddress(effects, {
      packageId: 'qbittorrent',
      hostId: qbittorrentHostId,
      internalPort: qbittorrentPort,
      ssl: false,
    })
    .const()

  const prowlarrAddress = await sdk.host
    .getBridgeAddress(effects, {
      packageId: 'prowlarr',
      hostId: prowlarrHostId,
      internalPort: prowlarrPort,
      ssl: false,
    })
    .const()
  // StartOS can run main with a dependency older than its version range.
  const [qbittorrentPublic, prowlarrPublic] = await Promise.all(
    (['qbittorrent', 'prowlarr'] as const).map((id) =>
      sdk
        .getServiceManifest(effects, id, (m) => m?.volumes.includes('public'))
        .const(),
    ),
  )
  const needsUpdate =
    qbittorrentPublic === false
      ? 'qBittorrent'
      : prowlarrPublic === false
        ? 'Prowlarr'
        : null
  if (!qbittorrentAddress || !prowlarrAddress || needsUpdate) {
    const message = needsUpdate
      ? i18n('Update ${dependency} to a version that shares its API key', {
          dependency: needsUpdate,
        })
      : !qbittorrentAddress
        ? i18n('qBittorrent is not installed, so cross-seed is not running.')
        : i18n('Prowlarr is not installed, so cross-seed is not running.')
    return sdk.Daemons.of(effects).addHealthCheck('dependencies', {
      ready: {
        display: i18n('Dependencies'),
        gracePeriod: 0,
        trigger: sdk.trigger.onceTrigger,
        fn: () => ({ result: 'failure', message }),
      },
      requires: [],
    })
  }

  const subcontainer = sdk.SubContainer.of(
    effects,
    { imageId: 'cross-seed' },
    sdk.Mounts.of().mountVolume({
      volume: sdk.volumes.main,
      subpath: 'config',
      mountpoint: '/config',
      readonly: false,
    }),
    'cross-seed-sub',
  )

  const mountAssets = () =>
    sdk.Mounts.of().mountAssets({
      subpath: null,
      mountpoint: '/assets',
      type: 'directory',
    })

  // Separate from cross-seed's, whose init would kill it.
  const shimSubcontainer = sdk.SubContainer.of(
    effects,
    { imageId: 'cross-seed' },
    mountAssets()
      .mountDependency<typeof qbittorrentManifest>({
        dependencyId: 'qbittorrent',
        volumeId: 'public',
        subpath: null,
        mountpoint: qbittorrentMountpoint,
        readonly: true,
      })
      .mountDependency<typeof prowlarrManifest>({
        dependencyId: 'prowlarr',
        volumeId: 'public',
        subpath: null,
        mountpoint: prowlarrMountpoint,
        readonly: true,
      }),
    'dependency-auth-sub',
  )
  const shimRootfs = await shimSubcontainer.rootfs

  // qBittorrent reports save paths under /mnt/volumes/<name>; mounting every
  // grant at the same path lets cross-seed open and link those files.
  const grants = await sdk.getSharedVolumes(effects).const()
  const unavailable: string[] = []
  const mounted: string[] = []
  const writableMounts: string[] = []
  for (const volume of grants) {
    const mountpoint = sharedVolumePath(volume.name)
    // A writable grant does not opt cross-seed into writes.
    const readonly = volume.readonly || !store.linking
    const outcome = await subcontainer.tryMountSharedVolume({
      id: volume.id,
      mountpoint,
      readonly,
    })
    if (outcome.kind === 'unavailable') {
      unavailable.push(volume.name)
      continue
    }
    mounted.push(mountpoint)
    if (!readonly) writableMounts.push(mountpoint)
  }

  // Chosen folders become cross-seed's dataDirs; a folder on a revoked or offline volume is skipped.
  const searchRoots = store.searchFolders.length
    ? store.searchFolders.flatMap(({ volumeId, subfolder }) => {
        const grant = grants.find((v) => v.id === volumeId)
        const mountpoint = grant && sharedVolumePath(grant.name)
        return mountpoint && mounted.includes(mountpoint)
          ? [posix.join(mountpoint, subfolder ?? '')]
          : []
      })
    : null
  const missingFolders = store.searchFolders.length - (searchRoots?.length ?? 0)
  if (searchRoots && !searchRoots.length)
    return sdk.Daemons.of(effects).addHealthCheck('search-folders', {
      ready: {
        display: i18n('Cross-seed Folders'),
        gracePeriod: 0,
        trigger: sdk.trigger.onceTrigger,
        fn: () => ({
          result: 'failure',
          message: i18n(
            'None of the chosen folders is available, so cross-seed is not running. Give cross-seed access to their volumes again, or run Cross-seed Folders.',
          ),
        }),
      },
      requires: [],
    })
  const writableLinkDirs = writableMounts.map(
    (mountpoint) => `${mountpoint}/${linkSubfolder}`,
  )

  const qbittorrentKey = FileHelper.string(
    `${shimRootfs}${qbittorrentKeyPath}`,
  ).read((key) => key.trim())
  // Linking is opt-in; cross-seed only writes to shared volumes once it is enabled.
  const getLinking = async (signal?: AbortSignal) => {
    if (!store.linking || !writableMounts.length) return false
    if (searchRoots)
      return (
        searchRoots.every(
          (root) =>
            isWithin(root, writableMounts) && !isWithin(root, writableLinkDirs),
        ) && !writableLinkDirs.some((dir) => isWithin(dir, searchRoots))
      )
    try {
      const key = await qbittorrentKey.once()
      return key
        ? await qbittorrentPathsAreMounted(
            qbittorrentAddress,
            key,
            writableMounts,
            signal,
          )
        : null
    } catch {
      return null
    }
  }
  // cross-seed has no unlinked injection fallback with linkDirs configured.
  const linking = (await getLinking()) === true
  const linkDirs = linking ? writableLinkDirs : []

  const prowlarrApiKey = await FileHelper.string(
    `${shimRootfs}${prowlarrKeyPath}`,
  )
    .read(
      (key) => key.trim(),
      (prev, next) => next === null || prev === next,
    )
    .const(effects)

  const torznab = store.prowlarrIndexers.map(({ id }) => torznabUrl(id))
  const config = {
    apiKey: store.apiKey,
    // Scoped webhooks must pass through the proxy. Null listens on both families.
    host: searchRoots ? '127.0.0.1' : null,
    port: searchRoots ? scopedDaemonApiPort : apiPort,
    torznab,
    sonarr: [],
    radarr: [],
    notificationWebhookUrls: [],
    torrentClients: [`qbittorrent:http://startos:startos@${authShimAddress}`],
    // Chosen folders replace qBittorrent's torrent list as the search source.
    useClientTorrents: searchRoots === null,
    dataDirs: searchRoots ?? [],
    linkDirs,
    linkType: 'hardlink',
    linkCategory: 'cross-seed-link',
    flatLinking: false,
    // Flexible matching and season packs from episodes need a link folder.
    matchMode: linking ? 'flexible' : 'strict',
    seasonFromEpisodes: linking ? 1 : null,
    skipRecheck: true,
    autoResumeMaxDownload: 52428800,
    ignoreNonRelevantFilesToResume: false,
    maxDataDepth: 2,
    torrentDir: null,
    outputDir: null,
    includeSingleEpisodes: false,
    includeNonVideos: false,
    fuzzySizeThreshold: 0.02,
    excludeOlder: '2 weeks',
    excludeRecentSearch: '3 days',
    action: 'inject',
    duplicateCategories: false,
    rssCadence: '30 minutes',
    searchCadence: '1 day',
    snatchTimeout: '30 seconds',
    searchTimeout: '2 minutes',
    searchLimit: 400,
    blockList: [],
    delay: 30,
  }

  return sdk.Daemons.of(effects)
    .addOneshot('chown', {
      subcontainer,
      exec: { command: ['chown', '-R', runAs, '/config'], user: 'root' },
      requires: [],
    })
    .addDaemon('dependency-auth', {
      subcontainer: shimSubcontainer,
      exec: {
        command: ['node', '/assets/dependency-auth.mjs'],
        user: runAs,
        env: {
          QBT_URL: `http://${qbittorrentAddress}`,
          QBT_API_KEY_FILE: qbittorrentKeyPath,
          PROWLARR_URL: `http://${prowlarrAddress}`,
          PROWLARR_API_KEY_FILE: prowlarrKeyPath,
          SHIM_PORT: String(authShimPort),
        },
      },
      ready: {
        display: null,
        fn: () =>
          sdk.healthCheck.checkPortListening(effects, authShimPort, {
            successMessage: '',
            errorMessage: '',
          }),
      },
      requires: [],
    })
    .addDaemon('scoped-api', () =>
      searchRoots
        ? {
            subcontainer: sdk.SubContainer.of(
              effects,
              { imageId: 'cross-seed' },
              mountAssets(),
              'scoped-api-sub',
            ),
            exec: {
              command: ['node', '/assets/scoped-api.mjs'],
              user: runAs,
              env: {
                API_PORT: String(apiPort),
                CROSS_SEED_URL: `http://127.0.0.1:${scopedDaemonApiPort}`,
                SEARCH_FOLDERS: JSON.stringify(searchRoots),
              },
            },
            ready: {
              display: null,
              fn: () =>
                sdk.healthCheck.checkPortListening(effects, apiPort, {
                  successMessage: '',
                  errorMessage: '',
                }),
            },
            requires: [],
          }
        : null,
    )
    .addDaemon('primary', {
      subcontainer,
      exec: {
        command: sdk.useEntrypoint(['daemon']),
        runAsInit: true,
        user: runAs,
        env: { CROSS_SEED_CONFIG: JSON.stringify(config), TZ: 'Etc/UTC' },
      },
      ready: {
        display: i18n('cross-seed'),
        fn: () =>
          sdk.healthCheck.checkWebUrl(
            effects,
            `http://127.0.0.1:${apiPort}/api/ping`,
            {
              successMessage: i18n('cross-seed is running'),
              errorMessage: i18n(
                'cross-seed is not responding. Check the logs for configuration errors.',
              ),
            },
          ),
      },
      requires: searchRoots
        ? ['chown', 'dependency-auth', 'scoped-api']
        : ['chown', 'dependency-auth'],
    })
    .addHealthCheck('prowlarr', {
      ready: {
        display: i18n('Prowlarr Indexers'),
        gracePeriod: 0,
        trigger: pollDependency,
        fn: async (signal) => {
          if (!prowlarrApiKey)
            return {
              result: 'failure' as const,
              message: i18n("Prowlarr's API key is not available yet"),
            }
          let indexers
          try {
            indexers = await fetchProwlarrIndexers(
              prowlarrAddress,
              prowlarrApiKey,
              signal,
            )
          } catch {
            return {
              result: 'failure' as const,
              message: i18n(
                'Prowlarr is unreachable; cross-seed keeps the last indexers it read',
              ),
            }
          }
          // A changed set restarts cross-seed with the new Torznab URLs.
          if (
            !signal.aborted &&
            JSON.stringify(indexers) !== JSON.stringify(store.prowlarrIndexers)
          )
            // Replaces the list; a merge would keep removed indexers.
            await storeJson.update(effects, (current) =>
              current && !signal.aborted
                ? { ...current, prowlarrIndexers: indexers }
                : null,
            )
          return indexers.length
            ? {
                result: 'success' as const,
                message: i18n('Searching ${names}', {
                  names: indexers.map((i) => i.name).join(', '),
                }),
              }
            : {
                result: 'failure' as const,
                message: i18n('Prowlarr has no enabled torrent indexers'),
              }
        },
      },
      requires: [],
    })
    .addHealthCheck('search-folders', () =>
      searchRoots
        ? {
            ready: {
              display: i18n('Cross-seed Folders'),
              gracePeriod: 0,
              trigger: sdk.trigger.onceTrigger,
              fn: () =>
                missingFolders
                  ? {
                      result: 'failure' as const,
                      message: i18n(
                        '${count} chosen folders are not available and are skipped; check their volumes or run Cross-seed Folders',
                        { count: String(missingFolders) },
                      ),
                    }
                  : {
                      result: 'success' as const,
                      message: i18n('Searching only: ${folders}', {
                        folders: searchRoots.join(', '),
                      }),
                    },
            },
            requires: [],
          }
        : null,
    )
    .addHealthCheck('shared-volumes', {
      ready: {
        display: i18n('Shared Volumes'),
        gracePeriod: 0,
        trigger:
          store.linking && writableMounts.length && !searchRoots
            ? pollDependency
            : sdk.trigger.onceTrigger,
        fn: async (signal) => {
          const observed = await getLinking(signal)
          if (!signal.aborted && observed !== null && observed !== linking)
            await sdk.restart(effects)

          if (unavailable.length)
            return {
              result: 'failure' as const,
              message: i18n('Not available: ${names}', {
                names: unavailable.join(', '),
              }),
            }
          if (!grants.length)
            return { result: 'disabled' as const, message: null }
          if (observed === null)
            return {
              result: 'failure' as const,
              message: i18n('Could not verify qBittorrent save locations'),
            }
          return {
            result: 'success' as const,
            message: linking
              ? i18n('Linking into: ${dirs}', { dirs: linkDirs.join(', ') })
              : !store.linking
                ? i18n('Linking is off; exact matches only')
                : searchRoots && writableMounts.length
                  ? i18n(
                      'Exact matches only: chosen folders need writable volumes and must not overlap link folders',
                    )
                  : writableMounts.length
                    ? i18n(
                        'Exact matches only: some qBittorrent save paths lack writable shared storage',
                      )
                    : i18n(
                        'Exact matches only: no writable shared volumes are mounted',
                      ),
          }
        },
      },
      requires: [],
    })
})
