import { sdk } from '../sdk'
import { resetApiKey, viewApiKey } from './apiKey'
import { searchFolders } from './searchFolders'

export const actions = sdk.Actions.of()
  .addAction(searchFolders)
  .addAction(viewApiKey)
  .addAction(resetApiKey)
