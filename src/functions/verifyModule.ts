import { strAfterLast } from '../utilities/strAfterLast'
import { makeFilepath } from '../utilities/makeFilepath'
import { regexEscape } from '../utilities/regexEscape'
import { readdirSync, readFileSync, statSync } from 'fs'
import { fileExists } from 'test-filesystem'
import { checkPackageExports } from './checkPackageExports'

/**
 * Check if the current path contains the module we are looking for.
 * @param moduleName
 * @param current
 */
export const verifyModule = (moduleName: string, current: string): string[] | null => {
  let tempName = moduleName.includes('/') ? strAfterLast(moduleName, '/') : moduleName
  tempName = makeFilepath(tempName)
  tempName = regexEscape(tempName)
  if (tempName.includes('\\$\\{')) {
    // now that we already did the escape, we need to check the pattern as escaped, then replace with wildcard
    tempName = tempName.replace(/(\\\$\\{.+\\})+/g, '.+')
  }
  const moduleRegex = new RegExp(`^${tempName}$`)
  const pathStats = statSync(current)
  if (pathStats.isDirectory()) {
    const dirFiles = readdirSync(current)
    const foundFiles = dirFiles.filter((filePath: string): boolean => moduleRegex.test(filePath))
    if (foundFiles.length) {
      return foundFiles
        .map((found: string) => makeFilepath(current, found))
        .filter(fileExists)
    }
    if (dirFiles.includes('package.json')) {
      // package.json was in the files we found, use it to get more information on this module
      const packagePath = `${current}/package.json`
      const packageContent = JSON.parse(readFileSync(packagePath).toString())
      const relativeName = `./${tempName}`
      if (typeof packageContent.exports !== 'undefined' && typeof packageContent.exports[relativeName] !== 'undefined') {
        // A subpath maps to a file, or to conditions to pick from ({"node": ..., "default": ...})
        const target = packageContent.exports[relativeName]
        const found = typeof target === 'string' ? makeFilepath(current, target) : checkPackageExports(target, current)
        if (found) {
          return [found]
        }
      }
    }
  }
  return null
}
