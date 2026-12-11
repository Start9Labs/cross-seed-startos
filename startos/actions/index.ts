import { sdk } from '../sdk'
import { resetApiKey, viewApiKey } from './apiKey'
import { linking } from './linking'
import { searchFolders } from './searchFolders'
import { searchSettings } from './searchSettings'

export const actions = sdk.Actions.of()
  .addAction(searchSettings)
  .addAction(searchFolders)
  .addAction(linking)
  .addAction(viewApiKey)
  .addAction(resetApiKey)
