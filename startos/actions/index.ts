import { sdk } from '../sdk'
import { resetApiKey, viewApiKey } from './apiKey'
import { linking } from './linking'
import { searchFolders } from './searchFolders'

export const actions = sdk.Actions.of()
  .addAction(searchFolders)
  .addAction(linking)
  .addAction(viewApiKey)
  .addAction(resetApiKey)
