import { existsSync, readFileSync } from 'fs'
import { makeFilepath } from '../utilities/makeFilepath'
import { strBeforeLast } from '../utilities/strBeforeLast'
import { fileExists } from 'test-filesystem'
import { checkPackageExports } from './checkPackageExports'

/**
 * Find the file a package's own subpath import (#name, from the "imports" field of the nearest package.json above
 * the importing file) points to. A target can be a path or conditions to pick from ({"node": ..., "default": ...}),
 * picked the same way as "exports".
 * @param current - The directory of the importing file.
 * @param moduleName - The import, starting with #.
 */
export const resolveSubpathImport = (current: string, moduleName: string): string | null => {
  for (let directory = makeFilepath(current); directory; directory = directory.includes('/') ? strBeforeLast(directory, '/') : '') {
    const packagePath = makeFilepath(directory, 'package.json')
    if (!existsSync(packagePath)) {
      continue
    }
    const imports = JSON.parse(readFileSync(packagePath).toString()).imports
    const target = imports ? imports[moduleName] : undefined
    if (typeof target === 'undefined') {
      return null
    }
    const found = typeof target === 'string' ? makeFilepath(directory, target) : checkPackageExports(target, directory)
    return found && fileExists(found) ? found : null
  }
  return null
}
