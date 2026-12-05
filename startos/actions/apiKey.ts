import { utils } from '@start9labs/start-sdk'
import { storeJson } from '../fileModels/store.json'
import { i18n } from '../i18n'
import { sdk } from '../sdk'

export const generateApiKey = () =>
  utils.getDefaultString({ charset: 'a-z,A-Z,0-9', len: 32 })

const apiKeyResult = (apiKey: string) => ({
  version: '1' as const,
  title: i18n('API Key'),
  message: i18n(
    'Send it as the X-Api-Key header or the apikey query parameter on requests to the API interface.',
  ),
  result: {
    type: 'single' as const,
    value: apiKey,
    masked: true,
    copyable: true,
    qr: false,
    launchable: false,
  },
})

export const viewApiKey = sdk.Action.withoutInput(
  'view-api-key',
  async () => ({
    name: i18n('View API Key'),
    description: i18n(
      "Show the key that cross-seed's API requires, for autobrr or a torrent client script.",
    ),
    warning: null,
    allowedStatuses: 'any',
    group: null,
    visibility: 'enabled',
  }),
  async () => {
    const apiKey = await storeJson.read((s) => s.apiKey).once()
    if (!apiKey) throw new Error('store.json has no API key')
    return apiKeyResult(apiKey)
  },
)

export const resetApiKey = sdk.Action.withoutInput(
  'reset-api-key',
  async () => ({
    name: i18n('Reset API Key'),
    description: i18n('Replace the API key with a new random one.'),
    warning: i18n(
      'Anything still using the old key, such as autobrr, stops working until you give it the new one. cross-seed restarts.',
    ),
    allowedStatuses: 'any',
    group: null,
    visibility: 'enabled',
  }),
  async ({ effects }) => {
    const apiKey = generateApiKey()
    await storeJson.merge(effects, { apiKey })
    return apiKeyResult(apiKey)
  },
)
