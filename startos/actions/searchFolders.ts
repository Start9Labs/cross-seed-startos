import { subfolderPattern } from 'qbittorrent-startos/startos/utils'
import { storeJson } from '../fileModels/store.json'
import { i18n } from '../i18n'
import { sdk } from '../sdk'

const { InputSpec, List, Value } = sdk

const inputSpec = InputSpec.of({
  folders: Value.list(
    List.obj(
      {
        name: i18n('Folders'),
        description: i18n(
          "cross-seed scans these folders and searches for the releases in them instead of qBittorrent's torrents. Each item directly inside a folder should be one release. Leave the list empty to search every torrent in qBittorrent.",
        ),
      },
      {
        spec: InputSpec.of({
          volume: Value.dynamicSelect(async ({ effects }) => {
            const grants = await sdk.getSharedVolumes(effects).once()
            return {
              name: i18n('Shared Volume'),
              description: i18n(
                'A shared volume cross-seed has access to. Read-only access is enough; give cross-seed access under Shared Volumes in StartOS.',
              ),
              default: grants[0]?.name ?? null,
              // Keyed by name for displayAs; names are unique, and the store keeps IDs.
              values: Object.fromEntries(
                grants.map(({ name }) => [name, name]),
              ),
              disabled: grants.length
                ? false
                : i18n(
                    'cross-seed has no access to a shared volume yet. Give it access under Shared Volumes in StartOS, then run this action again.',
                  ),
            }
          }),
          subfolder: Value.text({
            name: i18n('Subfolder'),
            description: i18n(
              'Folder on the shared volume, such as qbittorrent/movies. Leave empty for the whole volume.',
            ),
            default: null,
            required: false,
            placeholder: 'qbittorrent/movies',
            patterns: [subfolderPattern],
          }),
        }),
        displayAs: '{{volume}}{{#subfolder}}/{{subfolder}}{{/subfolder}}',
      },
    ),
  ),
})

export const searchFolders = sdk.Action.withInput(
  'search-folders',

  async () => ({
    name: i18n('Cross-seed Folders'),
    description: i18n(
      'Limit scheduled searches, RSS and announce matching to chosen folders. Explicit webhook paths are not limited. Changing the folders restarts cross-seed.',
    ),
    warning: null,
    allowedStatuses: 'any',
    group: null,
    visibility: 'enabled',
  }),

  inputSpec,

  async ({ effects }) => {
    const grants = await sdk.getSharedVolumes(effects).const()
    const folders =
      (await storeJson.read((s) => s.searchFolders).const(effects)) ?? []
    return {
      // A revoked volume keeps its ID, which saving rejects until the entry is removed.
      folders: folders.map(({ volumeId, subfolder }) => ({
        volume: grants.find((v) => v.id === volumeId)?.name ?? volumeId,
        subfolder,
      })),
    }
  },

  async ({ effects, input }) => {
    const grants = await sdk.getSharedVolumes(effects).once()
    const folders = input.folders.map(({ volume, subfolder }) => {
      const grant = grants.find((v) => v.name === volume)
      if (!grant)
        throw new Error(
          i18n('cross-seed has no access to a chosen shared volume'),
        )
      return {
        volumeId: grant.id,
        subfolder: subfolder?.replace(/^\/+|\/+$/g, '') || null,
      }
    })
    // Replaces the list; a merge would keep removed entries.
    await storeJson.update(effects, (store) =>
      store ? { ...store, searchFolders: folders } : null,
    )
    return null
  },
)
