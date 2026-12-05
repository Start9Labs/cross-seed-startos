import { FileHelper, z } from '@start9labs/start-sdk'
import { sdk } from '../sdk'

/** cross-seed's config file; the settings arrive at runtime in `CROSS_SEED_CONFIG`. */
export const configJsContents =
  'module.exports = JSON.parse(process.env.CROSS_SEED_CONFIG);\n'

export const configJs = FileHelper.string(
  { base: sdk.volumes.main, subpath: '/config/config.js' },
  z.string(),
)
