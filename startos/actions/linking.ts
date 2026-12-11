import { storeJson } from '../fileModels/store.json'
import { i18n } from '../i18n'
import { sdk } from '../sdk'

export const linking = sdk.Action.withoutInput(
  'linking',
  async ({ effects }) => {
    const enabled = await storeJson.read((s) => s.linking).const(effects)
    return {
      name: enabled ? i18n('Disable Linking') : i18n('Enable Linking'),
      description: i18n(
        'Let cross-seed hardlink matched files into a cross-seed folder on each shared volume it has read/write access to, so it can add matches whose file names differ. Without linking, cross-seed only reads your files and adds exact matches. Changing it restarts cross-seed.',
      ),
      warning: enabled
        ? null
        : i18n(
            'cross-seed can write hardlinks on writable shared volumes, including at the save paths of existing matches.',
          ),
      allowedStatuses: 'any',
      group: null,
      visibility: 'enabled',
    }
  },
  async ({ effects }) => {
    await storeJson.update(effects, (store) =>
      store ? { ...store, linking: !store.linking } : null,
    )
    return null
  },
)
