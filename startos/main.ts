import { FileHelper } from '@start9labs/start-sdk'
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
  fetchProwlarrIndexers,
  linkSubfolder,
  prowlarrMountpoint,
  qbittorrentMountpoint,
  qbittorrentShimPort,
  runAs,
  torznabUrl,
} from './utils'

export const main = sdk.setupMain(async ({ effects }) => {
  console.info(i18n('Starting cross-seed!'))

  const store = await storeJson
    .read((s) => ({
      apiKey: s.apiKey,
      prowlarrIndexers: s.prowlarrIndexers,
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
  // Both addresses are null while that package is uninstalled, when its volume can't be mounted.
  if (!qbittorrentAddress || !prowlarrAddress) {
    const message = !qbittorrentAddress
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
    sdk.Mounts.of()
      .mountVolume({
        volumeId: 'main',
        subpath: 'config',
        mountpoint: '/config',
        readonly: false,
      })
      .mountDependency<typeof prowlarrManifest>({
        dependencyId: 'prowlarr',
        volumeId: 'public',
        subpath: null,
        mountpoint: prowlarrMountpoint,
        readonly: true,
      }),
    'cross-seed-sub',
  )

  // Separate from cross-seed's, whose init would kill it.
  const shimSubcontainer = sdk.SubContainer.of(
    effects,
    { imageId: 'cross-seed' },
    sdk.Mounts.of()
      .mountAssets({ subpath: null, mountpoint: '/assets', type: 'directory' })
      .mountDependency<typeof qbittorrentManifest>({
        dependencyId: 'qbittorrent',
        volumeId: 'public',
        subpath: null,
        mountpoint: qbittorrentMountpoint,
        readonly: true,
      }),
    'qbittorrent-auth-sub',
  )

  // qBittorrent reports save paths under /mnt/volumes/<name>; mounting every
  // grant at the same path lets cross-seed open and link those files.
  const grants = await sdk.getSharedVolumes(effects).const()
  const unavailable: typeof grants = []
  for (const volume of grants) {
    const outcome = await subcontainer.tryMountSharedVolume({
      id: volume.id,
      mountpoint: sharedVolumePath(volume.name),
      readonly: volume.readonly,
    })
    if (outcome.kind === 'unavailable') unavailable.push(volume)
  }
  const mounted = grants.filter((volume) => !unavailable.includes(volume))
  const linkDirs = mounted
    .filter((volume) => !volume.readonly)
    .map((volume) => `${sharedVolumePath(volume.name)}/${linkSubfolder}`)

  const prowlarrApiKey = await FileHelper.string(
    `${await subcontainer.rootfs}${prowlarrMountpoint}/api-key`,
  )
    .read(
      (key) => key,
      (prev, next) => next === null || prev === next,
    )
    .const(effects)

  const torznab = prowlarrApiKey
    ? store.prowlarrIndexers.map(({ id }) =>
        torznabUrl(prowlarrAddress, prowlarrApiKey, id),
      )
    : []

  const linking = linkDirs.length > 0
  const config = {
    apiKey: store.apiKey,
    // Null listens on every IPv4 and IPv6 address; cross-seed rejects '::'.
    host: null,
    port: apiPort,
    torznab,
    sonarr: [],
    radarr: [],
    notificationWebhookUrls: [],
    torrentClients: [
      `qbittorrent:http://startos:startos@127.0.0.1:${qbittorrentShimPort}`,
    ],
    useClientTorrents: true,
    dataDirs: [],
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
    .addDaemon('qbittorrent-auth', {
      subcontainer: shimSubcontainer,
      exec: {
        command: ['node', '/assets/qbittorrent-auth.mjs'],
        user: runAs,
        env: {
          QBT_URL: `http://${qbittorrentAddress}`,
          QBT_API_KEY_FILE: `${qbittorrentMountpoint}/api-key`,
          SHIM_PORT: String(qbittorrentShimPort),
        },
      },
      ready: {
        display: null,
        fn: () =>
          sdk.healthCheck.checkPortListening(effects, qbittorrentShimPort, {
            successMessage: '',
            errorMessage: '',
          }),
      },
      requires: [],
    })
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
      requires: ['chown', 'qbittorrent-auth'],
    })
    .addHealthCheck('prowlarr', {
      ready: {
        display: i18n('Prowlarr Indexers'),
        gracePeriod: 0,
        trigger: async function* () {
          while (true) {
            yield
            await new Promise((resolve) => setTimeout(resolve, 5 * 60_000))
          }
        },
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
            JSON.stringify(indexers) !== JSON.stringify(store.prowlarrIndexers)
          )
            await storeJson.merge(effects, {
              prowlarrIndexers: indexers,
            })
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
    .addHealthCheck('shared-volumes', () =>
      grants.length
        ? {
            ready: {
              display: i18n('Shared Volumes'),
              gracePeriod: 0,
              trigger: sdk.trigger.onceTrigger,
              fn: () =>
                unavailable.length
                  ? {
                      result: 'failure' as const,
                      message: i18n('Not available: ${names}', {
                        names: unavailable.map((v) => v.name).join(', '),
                      }),
                    }
                  : {
                      result: 'success' as const,
                      message: linkDirs.length
                        ? i18n('Linking into: ${dirs}', {
                            dirs: linkDirs.join(', '),
                          })
                        : i18n(
                            'Read-only access only, so cross-seed adds exact matches only',
                          ),
                    },
            },
            requires: [],
          }
        : null,
    )
})
