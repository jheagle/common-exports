/* eslint-disable no-template-curly-in-string -- fixture source code, the ${...} is meant to stay literal */
import { resolveModule } from './resolveModule'
import { mkdirSync } from 'fs'
import { copyRealModules, setUp } from 'test-filesystem'

const tempDir = 'test-resolve-module/'
const modulesPath = `${tempDir}node_modules`
const srcPath = `${tempDir}src`

setUp.setDefaults(tempDir)

beforeEach(() => setUp.beforeEach()
  .then(() => {
    return mkdirSync(modulesPath, { recursive: true })
  })
)

afterEach(setUp.afterEach)

describe('resolveModule', () => {
  test('resolves path to module', () => {
    const moduleName = 'test-filesystem'
    const modulePath = `${modulesPath}/${moduleName}`
    mkdirSync(modulePath, { recursive: true })
    const foundModulePath = resolveModule(tempDir, moduleName)
    expect(foundModulePath).toEqual([modulePath])
  })

  test('resolves as empty array for module not found', () => {
    const moduleName = 'test-filesystem'
    const modulePath = `${modulesPath}/${moduleName}`
    mkdirSync(modulePath, { recursive: true })
    const foundModulePath = resolveModule(tempDir, moduleName + '-fake')
    expect(foundModulePath).toEqual([])
  })

  test('resolves adjacent module', () => {
    const moduleName = 'test-filesystem'
    const modulePath = `${modulesPath}/${moduleName}`
    mkdirSync(modulePath, { recursive: true })
    const otherModuleName = 'other-module'
    const otherModulePath = `${modulesPath}/${otherModuleName}`
    mkdirSync(otherModulePath, { recursive: true })
    const foundModulePath = resolveModule(otherModulePath, moduleName)
    expect(foundModulePath).toEqual(['test-resolve-module/node_modules/test-filesystem'])
  })

  test('resolves similar named modules', () => {
    const copyModules = [
      'micromark-extension-gfm',
      'micromark-extension-gfm-autolink-literal',
      'micromark-extension-gfm-footnote',
      'micromark-extension-gfm-strikethrough',
      'micromark-extension-gfm-table',
      'micromark-extension-gfm-tagfilter',
      'micromark-extension-gfm-task-list-item',
    ]
    copyRealModules(modulesPath, copyModules)
    expect(resolveModule(tempDir, 'micromark-extension-gfm')).toEqual(['test-resolve-module/node_modules/micromark-extension-gfm'])
    expect(resolveModule(tempDir, 'micromark-extension-gfm-${name}')).toEqual([
      'test-resolve-module/node_modules/micromark-extension-gfm-autolink-literal',
      'test-resolve-module/node_modules/micromark-extension-gfm-footnote',
      'test-resolve-module/node_modules/micromark-extension-gfm-strikethrough',
      'test-resolve-module/node_modules/micromark-extension-gfm-table',
      'test-resolve-module/node_modules/micromark-extension-gfm-tagfilter',
      'test-resolve-module/node_modules/micromark-extension-gfm-task-list-item',
    ])
  })

  test('resolves relative path', () => {
    copyRealModules(modulesPath, ['vfile'])
    expect(resolveModule(`${modulesPath}/vfile`, './lib/index.js')).toEqual([`${modulesPath}/vfile/lib/index.js`])
  })

  test('resolves a package\'s own subpath import, picking the node condition', () => {
    // vfile's "imports": {"#minpath": {"node": "./lib/minpath.js", "default": "./lib/minpath.browser.js"}}
    copyRealModules(modulesPath, ['vfile'])
    expect(resolveModule(`${modulesPath}/vfile/lib`, '#minpath')).toEqual([`${modulesPath}/vfile/lib/minpath.js`])
  })

  test('resolves relative vendor path when the package has no imports for it', () => {
    mkdirSync(`${tempDir}lib/vendor/ansi-styles`, { recursive: true })
    expect(resolveModule(`${tempDir}lib`, '#ansi-styles')).toEqual([`${tempDir}lib/vendor/ansi-styles`])
  })

  test('resolves deep nested paths', () => {
    // unified has its own copy of is-plain-obj; bail is shared at the top level
    copyRealModules(modulesPath, ['unified', 'bail'])
    expect(resolveModule(`${modulesPath}/unified`, 'is-plain-obj')).toEqual([`${modulesPath}/unified/node_modules/is-plain-obj`])
    expect(resolveModule(`${modulesPath}/unified`, 'bail')).toEqual([`${modulesPath}/bail`])
    expect(resolveModule(`${modulesPath}/unified`, './lib/index.js')).toEqual([`${modulesPath}/unified/lib/index.js`])
    expect(resolveModule(`${modulesPath}/unified/lib`, '#minpath')).toEqual([])
  })

  test('resolves down to root path', () => {
    mkdirSync(srcPath, { recursive: true })
    const moduleName = 'test-filesystem'
    const modulePath = `${modulesPath}/${moduleName}`
    mkdirSync(modulePath, { recursive: true })
    const foundModulePath = resolveModule(tempDir, moduleName, srcPath)
    expect(foundModulePath).toEqual([`${modulesPath}/${moduleName}`])
  })

  test('resolves down to root deeper root path', () => {
    mkdirSync(srcPath, { recursive: true })
    const moduleName = 'test-filesystem'
    const modulePath = `${modulesPath}/${moduleName}`
    mkdirSync(modulePath, { recursive: true })
    const rootPath = './'
    const dirPath = 'src'
    const foundModulePath = resolveModule(rootPath, moduleName, dirPath)
    expect(foundModulePath).toEqual([`node_modules/${moduleName}`])
  })

  test('module starts as file instead of directory', () => {
    const fileName = './gulpfile.mjs'
    const moduleName = 'gulp-babel'
    expect(resolveModule(fileName, moduleName, fileName)).toEqual(['node_modules/gulp-babel'])
  })

  test('get with specified export path', () => {
    copyRealModules(modulesPath, ['mdast-util-from-markdown', 'micromark'])
    const fileName = `${modulesPath}/mdast-util-from-markdown/lib/index.js`
    expect(resolveModule(fileName, 'micromark/stream', fileName)).toEqual(['test-resolve-module/node_modules/micromark/stream.js'])
  })

  test('some nested module is found', () => {
    copyRealModules(modulesPath, ['mdast-util-to-hast'])
    const fileName = `${modulesPath}/mdast-util-to-hast/lib/handlers/image-reference.js`
    expect(resolveModule(fileName, '../revert.js', fileName)).toEqual([`${modulesPath}/mdast-util-to-hast/lib/revert.js`])
  })
})
