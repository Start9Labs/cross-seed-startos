import { posix } from 'node:path'

/** Whether the path is one of the roots or inside one. */
export function isWithin(path, roots) {
  const normalized = posix.normalize(path).replace(/(.)\/$/, '$1')
  return roots.some(
    (root) => normalized === root || normalized.startsWith(`${root}/`),
  )
}
