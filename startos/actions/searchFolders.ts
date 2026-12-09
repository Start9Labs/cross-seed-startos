import type { T } from '@start9labs/start-sdk'
import { subfolderPattern } from 'qbittorrent-startos/startos/utils'
import { storeJson } from '../fileModels/store.json'
import { i18n } from '../i18n'
import { sdk } from '../sdk'

const { InputSpec, List, Value } = sdk

// Prefill and validation share the grants shown when the form opens.
const grantsByForm = new WeakMap<T.Effects, T.GrantedSharedVolume[]>()

async function inputSpec({ effects }: { effects: T.Effects }) {
  const grants = await sdk.getSharedVolumes(effects).once()
  grantsByForm.set(effects, grants)
  const volume = Value.dynamicSelect(() => ({
    name: i18n('Shared Volume'),
    description: i18n(
      'A shared volume cross-seed has access to. Read-only access is enough; give cross-seed access under Shared Volumes in StartOS.',
    ),
    default: grants[0]?.name ?? null,
    values: Object.fromEntries(grants.map(({ name }) => [name, name])),
    disabled: grants.length
      ? false
      : i18n(
          'cross-seed has no access to a shared volume yet. Give it access under Shared Volumes in StartOS, then run this action again.',
        ),
  })).map((name) => grants.find((grant) => grant.name === name)?.id ?? null)

  return InputSpec.of({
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
            volume,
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
          displayAs: `{{volume}}{{^volume}}${i18n('Unavailable volume')}{{/volume}}{{#subfolder}}/{{subfolder}}{{/subfolder}}`,
        },
      ),
    ),
  })
}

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
    const grants = grantsByForm.get(effects)!
    const folders =
      (await storeJson.read((s) => s.searchFolders).once()) ?? []
    return {
      folders: folders.map(({ volumeId, subfolder }) => ({
        volume: grants.find((grant) => grant.id === volumeId)?.name ?? null,
        subfolder,
      })),
    }
  },

  async ({ effects, input }) => {
    const grants = await sdk.getSharedVolumes(effects).once()
    const folders = input.folders.map(({ volume: volumeId, subfolder }) => {
      const grant = grants.find((grant) => grant.id === volumeId)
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
