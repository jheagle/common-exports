import { makeFilepath } from '../utilities/makeFilepath'
import { fileExists } from 'test-filesystem'
import { readFileSync } from 'fs'
import { ModuleInfo } from './makeModuleInfo'
import { importRegex } from './importRegex'
import { strBeforeLast } from '../utilities/strBeforeLast'

/**
 * The "type" of the package.json nearest the file, from its folder up to the package's own folder.
 * @param file - The module's main file.
 * @param packagePath - The module's folder.
 */
const nearestPackageType = (file: string | null, packagePath: string | null): string | undefined => {
  if (!packagePath) {
    return undefined
  }
  const root = makeFilepath(packagePath)
  let directory = file && file.startsWith(`${root}/`) ? strBeforeLast(file, '/') : root
  while (true) {
    const packageFile = makeFilepath(directory, 'package.json')
    if (fileExists(packageFile)) {
      return JSON.parse(readFileSync(packageFile).toString()).type
    }
    if (directory === root || !directory.includes('/')) {
      return undefined
    }
    directory = strBeforeLast(directory, '/')
  }
}

/**
 * Attempt to detect if the current module is a common js module.
 * @param moduleInfo - An object containing the path and file strings.
 */
export const isCommonModule = (moduleInfo: Pick<ModuleInfo, 'path' | 'file'>): boolean => {
  // Node's own resolution lets a file's own extension override the package's "type" field: .cjs is always
  // CommonJS and .mjs is always an ES module, regardless of what the nearest package.json says. Only a plain
  // .js file (or no clear extension) falls back to the package-level type check below.
  if (moduleInfo.file && moduleInfo.file.endsWith('.cjs')) {
    return true
  }
  if (moduleInfo.file && moduleInfo.file.endsWith('.mjs')) {
    return false
  }
  // Like Node, the package.json nearest the file decides, so a dual package's cjs/package.json ("type":
  // "commonjs") wins over its root's "type": "module"
  const type = nearestPackageType(moduleInfo.file, moduleInfo.path)
  if (type === 'module') {
    return false
  }
  if (type === 'commonjs') {
    return true
  }
  if (!fileExists(moduleInfo.file)) {
    // Some native modules don't exist, hope for the best.
    return true
  }
  const mainContents = readFileSync(moduleInfo.file).toString()
  return /require\(['`"].+['`"]\)/.test(mainContents) && !importRegex().test(mainContents)
}
