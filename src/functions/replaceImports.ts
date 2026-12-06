import { cpSync } from 'fs'
import { strBeforeLast } from '../utilities/strBeforeLast'
import { makeFilepath } from '../utilities/makeFilepath'
import { fileExists } from 'test-filesystem'
import { makeCommon, makeCommonConfig } from '../main'
import { regexEscape } from '../utilities/regexEscape'
import { makeRelativePath } from '../utilities/makeRelativePath'
import { ModuleInfo } from './makeModuleInfo'
import { streamToPromise } from '../utilities/streamToPromise'

export type reduceImports = (content: string, importFile: ModuleInfo) => string

/**
 * Whether one file is waiting on another, directly or through the files it waits on.
 * @param waitsOn - Which source files each file is waiting on.
 * @param from - The file that might be waiting.
 * @param target - The file it might be waiting on.
 */
const isWaitingOn = (waitsOn: Map<string, Set<string>>, from: string, target: string): boolean => {
  const seen = new Set<string>()
  const queue = [from]
  while (queue.length) {
    const file = queue.shift() as string
    if (file === target) return true
    if (seen.has(file)) continue
    seen.add(file)
    queue.push(...(waitsOn.get(file) ?? []))
  }
  return false
}

/**
 * Take a srcPath, destPath, then return a function to reduce the content for replacing file imports.
 * @param srcPath - The original path of the file to be updated.
 * @param destPath - The outgoing path of the file once updated.
 * @param config - Additional configuration options.
 * @param pending - Recursive conversions started for discovered imports are pushed
 * here as promises, so the caller can await them before considering the current file done. makeCommon's own
 * recursive calls don't block; without this, a file could be reported "finished" before its own dependencies (or
 * their dependencies, arbitrarily deep) have actually finished being written.
 * @param inProgress - Tracks recursive conversions already started (by
 * destination path), shared across the whole call tree. A dependency reachable from multiple import chains would
 * otherwise be independently, redundantly re-converted every time it's encountered again while its first
 * conversion is still in flight (the fileExists check below can't catch this - the file isn't written yet) -
 * each duplicate spawning its own full sub-tree of further duplicates, which is what caused this function's
 * historical OOM crash. Reusing the same in-flight promise instead of starting a new one avoids that entirely.
 * @param ancestors - Source files currently being converted above this one, in this
 * same branch. Real packages can have genuine circular imports (two files that import each other) - waiting for
 * such a target's conversion to finish before this file is done would deadlock, since its own conversion is
 * simultaneously waiting on this one. A target already in this set is already in flight further up the same
 * chain - don't wait on it again here.
 * @param outputRoots - Every folder this call tree copied a package (or a private node_modules folder)
 * into, shared across the whole call tree. Those wholesale copies can carry an ESM sibling's original package.json
 * (see stripEsmType.ts); the outermost makeCommon sweeps these folders afterwards, since they can sit outside
 * destPath (dependencies are written relative to it, e.g. destPath/../some-package).
 * @param waitsOn - Which source files each file is waiting on, shared across the whole call tree. ancestors only
 * catches a cycle within one branch; two branches can also wait on each other (A, started from one parent, imports
 * B while B, started from another, imports A), and each would wait forever. A file doesn't wait on a target that
 * is already waiting on it, directly or through others. Whoever started the target's conversion still waits on it,
 * so the outermost call still finishes last.
 */
export const replaceImports = (srcPath: string, destPath: string, config: makeCommonConfig = {}, pending: Array<Promise<void>> = [], inProgress: Map<string, Promise<void>> = new Map(), ancestors: Set<string> = new Set(), outputRoots: Set<string> = new Set(), waitsOn: Map<string, Set<string>> = new Map()): reduceImports =>
  (content: string, importFile: ModuleInfo): string => {
    if (!importFile.file || !importFile.path) {
      console.error('Unable to find module', srcPath, importFile)
      return content
    }
    let relativePath = makeRelativePath(srcPath, importFile.file)
    let newDest = destPath
    if (newDest.endsWith('.js') || newDest.endsWith('.mjs') || newDest.endsWith('.cjs')) {
      newDest = strBeforeLast(newDest, '/')
    }
    let modulePath = makeFilepath(newDest, relativePath)
    if (modulePath.endsWith('.mjs')) {
      modulePath = strBeforeLast(modulePath, '.mjs') + '.js'
    }
    let moduleDir = modulePath
    if (moduleDir.endsWith('.js') || moduleDir.endsWith('.mjs') || moduleDir.endsWith('.cjs')) {
      moduleDir = strBeforeLast(moduleDir, '/')
    }
    if (importFile.isCommon) {
      // Already CommonJS-compatible - copy it as-is instead of converting it. It can't be left alone entirely:
      // the vendor output doesn't mirror the original node_modules layout closely enough for Node's own
      // resolution to find it from its new location otherwise. Gated on fileExists since cpSync is a cheap,
      // idempotent, purely synchronous side effect - safe to skip once something has already put a file there.
      if (!fileExists(modulePath)) {
        // moduleDir mirrors the directory containing the main *file*, which may be nested several levels inside
        // the package itself (e.g. a package whose main is ./dist/cjs/index.cjs) - walk back up the same number
        // of levels to find the destination that actually corresponds to the package root (importFile.path).
        // How many directory levels the main file sits below the package root (0 when it's directly in the
        // package's own root, e.g. get-stream/index.js). Computed by comparing segment counts directly rather
        // than via makeRelativePath, which has its own edge case stripping the final shared segment when the
        // "from" path's last remaining piece has no trailing slash.
        const fileDirDepth = strBeforeLast(importFile.file, '/').split('/').length
        const packageDepth = importFile.path.split('/').length
        const depthWithinPackage = fileDirDepth - packageDepth
        let packageRootDest = moduleDir
        for (let level = 0; level < depthWithinPackage; level++) {
          packageRootDest = strBeforeLast(packageRootDest, '/')
        }
        // Whether it's safe to widen the copy to the package's whole node_modules parent depends on the SOURCE
        // side, not the destination: a package nested inside another package's own PRIVATE node_modules (e.g.
        // execa/node_modules/get-stream) has a small, package-scoped node_modules folder, safe to copy wholesale
        // so any sibling it reaches via a relative path (e.g. npm-deduped side-by-side packages) comes along too.
        // A package living directly in the shared, project-level node_modules has no such private folder - its
        // "parent" IS the single node_modules shared by every other package being converted, and copying that
        // wholesale would dump every unrelated package into the vendor tree unconverted. Detect "private"
        // purely from the path string (no filesystem access, so this also works against synthetic/mocked
        // paths in unit tests): a private node_modules folder always sits inside another package, meaning its
        // OWN parent path still contains a further "node_modules" segment somewhere above it; the single shared
        // root node_modules never does.
        const sourceModulesDir = strBeforeLast(importFile.path, '/')
        const sourceModulesOwner = strBeforeLast(sourceModulesDir, '/')
        const isPrivatelyNested = sourceModulesOwner.includes('node_modules')
        const copyDest = isPrivatelyNested ? strBeforeLast(packageRootDest, '/') : packageRootDest
        cpSync(isPrivatelyNested ? sourceModulesDir : importFile.path, copyDest, { recursive: true })
        outputRoots.add(copyDest)
      }
    } else if (!ancestors.has(importFile.file)) {
      // Unlike the copy above, this isn't gated on fileExists: a wholesale sibling copy (just above) may have
      // already dumped a raw, unconverted file at this exact path as a side effect of copying a *different*,
      // privately-nested common package's whole node_modules folder - that folder can easily contain a mix of
      // common and ESM siblings, and the copy has no way to tell them apart. Only inProgress (real conversions
      // this function itself started) should ever be trusted to mean "already handled" for an ESM target.
      let conversion = inProgress.get(modulePath)
      const started = Boolean(conversion)
      if (!conversion) {
        conversion = streamToPromise(makeCommon(importFile.file, moduleDir, config, inProgress, ancestors, outputRoots, waitsOn))
        inProgress.set(modulePath, conversion)
      }
      // A conversion this file started is always waited on: nothing else is waiting on it yet
      if (!started || !isWaitingOn(waitsOn, importFile.file, srcPath)) {
        if (!waitsOn.has(srcPath)) waitsOn.set(srcPath, new Set())
        waitsOn.get(srcPath)?.add(importFile.file)
        pending.push(conversion)
      }
    }
    const moduleName = regexEscape(importFile.module)
    const moduleMatch = new RegExp(`(['"\`])${moduleName}['"\`]`)
    if (importFile.module.includes('${')) {
      const replaceName = moduleName.replace(/(\\\$\\{.+\\})+/g, '.+')
      const replaceFor = new RegExp(`(.+/)(${replaceName})(/.+)`, 'g')
      relativePath = relativePath.replace(replaceFor, '$1' + importFile.module + '$3')
    }
    if (relativePath.endsWith('.mjs')) {
      // Handle wrong ending conversion from .mjs to .js file extension
      relativePath = strBeforeLast(relativePath, '.mjs') + '.js'
    }
    if (!/^\.+\//.test(relativePath)) {
      relativePath = `./${relativePath}`
    }
    return content.replace(moduleMatch, `$1${relativePath}$1`)
  }
