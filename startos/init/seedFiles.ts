import { generateApiKey } from '../actions/apiKey'
import { storeJson } from '../fileModels/store.json'
import { sdk } from '../sdk'

export const seedFiles = sdk.setupOnInit(async (effects) => {
  const apiKey = await storeJson.read((s) => s.apiKey).once()
  if (!apiKey) await storeJson.merge(effects, { apiKey: generateApiKey() })
})
