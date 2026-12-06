import { strAfterLast } from '../utilities/strAfterLast'
import { makeFilepath } from '../utilities/makeFilepath'
import { fileExists } from 'test-filesystem'
import { strBeforeLast } from '../utilities/strBeforeLast'
import { makeRelativePath } from '../utilities/makeRelativePath'
import { verifyModule } from './verifyModule'
import { resolveSubpathImport } from './resolveSubpathImport'

const modulesDirectory: string = 'node_modules'

/**
 * Search for the given module and return the full path.
 * @param root - The base path for searching.
 * @param moduleName - The import name used for retrieving the module.
 * @param current - The current directory we are checking for module matches.
 */
export const resolveModule = (root: string, moduleName: string, current: string = ''): string[] => {
  root = makeFilepath(root)
  if (!current) {
    current = root
  }
  let hasFullPath = true
  if (moduleName.startsWith('#')) {
    // The package's own "imports" first; otherwise the older layout of a vendor folder next to the file
    const subpathImport = resolveSubpathImport(current, moduleName)
    if (subpathImport) {
      return [subpathImport]
    }
    moduleName = moduleName.slice(1)
    current = makeFilepath(current, 'vendor')
    hasFullPath = false
  }
  if (moduleName.startsWith('./')) {
    moduleName = moduleName.slice(2)
    hasFullPath = false
  }
  if (moduleName.startsWith('../')) {
    moduleName = moduleName.slice(3)
    hasFullPath = false
  }
  if (hasFullPath) {
    // Given longer paths, reduce them to relative parts
    moduleName = makeRelativePath(root, moduleName)
  }
  const tempCurrent = makeFilepath(current, strBeforeLast(moduleName, '/'))
  if (fileExists(tempCurrent)) {
    const result = verifyModule(moduleName, tempCurrent)
    if (result !== null) {
      return result
    }
  }
  if (current === modulesDirectory) {
    return []
  }
  let hasModules = false
  if (strAfterLast(current, '/') === modulesDirectory) {
    hasModules = true
    current = makeFilepath(current, '../../')
  }
  const next = makeFilepath(current, modulesDirectory)
  if (next === root || !next) {
    return []
  }
  if (hasModules && root !== current && current) {
    // Check relative non-modules paths, skip this bit if this is already root level
    return resolveModule(root, moduleName, current)
  }
  return resolveModule(root, moduleName, next)
}
