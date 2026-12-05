import { i18n } from './i18n'
import { sdk } from './sdk'
import { apiHostId, apiPort } from './utils'

export const setInterfaces = sdk.setupInterfaces(async ({ effects }) => {
  const apiMulti = sdk.MultiHost.of(effects, apiHostId)
  const apiOrigin = await apiMulti.bindPort(apiPort, {
    protocol: 'http',
    preferredExternalPort: apiPort,
  })
  const api = sdk.createInterface(effects, {
    name: i18n('API'),
    id: 'api',
    description: i18n(
      "cross-seed's webhook and announce API, for autobrr and torrent client scripts. Requests need the API key.",
    ),
    type: 'api',
    masked: true,
    schemeOverride: null,
    username: null,
    path: '',
    query: {},
  })
  return [await apiOrigin.export([api])]
})
