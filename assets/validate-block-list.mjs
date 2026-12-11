import { readFileSync } from 'node:fs'
import { VALIDATION_SCHEMA } from '/usr/src/cross-seed/dist/configSchema.js'
import { initializeLogger, logger } from '/usr/src/cross-seed/dist/logger.js'

initializeLogger({})
const blockList = JSON.parse(readFileSync(0, 'utf8'))
const result = VALIDATION_SCHEMA.sourceType().shape.blockList.safeParse(blockList)
if (!result.success) {
  console.error(result.error.issues.map(({ message }) => message).join('\n'))
  process.exitCode = 1
}
logger.close()
