import {
  sharedVolumePath,
  subfolderPattern,
} from 'qbittorrent-startos/startos/utils'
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
              default: grants[0]?.id ?? null,
              // StartOS resolves selection IDs from unique display labels.
              values: Object.fromEntries(
                grants.map(({ id, name }) => [id, sharedVolumePath(name)]),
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

  async ({ effects }) => ({
    folders: (
      (await storeJson.read((s) => s.searchFolders).const(effects)) ?? []
    ).map(({ volumeId, subfolder }) => ({ volume: volumeId, subfolder })),
  }),

  async ({ effects, input }) => {
    const grants = await sdk.getSharedVolumes(effects).once()
    const unknown = input.folders.filter(
      ({ volume }) => !grants.some((v) => v.id === volume),
    )
    if (unknown.length)
      throw new Error(
        i18n('cross-seed has no access to a chosen shared volume'),
      )
    const folders = input.folders.map(({ volume, subfolder }) => ({
      volumeId: volume,
      subfolder: subfolder?.replace(/^\/+|\/+$/g, '') || null,
    }))
    // Replaces the list; a merge would keep removed entries.
    await storeJson.update(effects, (store) =>
      store ? { ...store, searchFolders: folders } : null,
    )
    return null
  },
)
