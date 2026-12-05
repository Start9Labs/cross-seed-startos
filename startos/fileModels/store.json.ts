import { FileHelper, z } from '@start9labs/start-sdk'
import { sdk } from '../sdk'

const shape = z.looseObject({
  apiKey: z.string(),
  // Last indexer set read from Prowlarr; kept while Prowlarr is unreachable.
  prowlarrIndexers: z
    .array(z.looseObject({ id: z.number(), name: z.string() }))
    .catch([]),
})

export const storeJson = FileHelper.json(
  { base: sdk.volumes.main, subpath: '/store.json' },
  shape,
)
