import { sdk } from '../sdk'
import { resetApiKey, viewApiKey } from './apiKey'

export const actions = sdk.Actions.of()
  .addAction(viewApiKey)
  .addAction(resetApiKey)
