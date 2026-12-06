/* eslint-disable no-template-curly-in-string -- fixture source code, the ${...} is meant to stay literal */
import { verifyModule } from './verifyModule'
import { mkdirSync, writeFileSync } from 'fs'
import { copyRealModules, setUp } from 'test-filesystem'

const tempDir = 'test-verify-module/'
const modulesPath = `${tempDir}node_modules`

setUp.setDefaults(tempDir)

beforeEach(() => setUp.beforeEach()
  .then(() => {
    return mkdirSync(modulesPath, { recursive: true })
  })
)

afterEach(setUp.afterEach)

describe('verifyModule', () => {
  test('finds all matching similar packages', () => {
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
    const moduleName = 'micromark-extension-gfm-${name}'
    expect(verifyModule(moduleName, modulesPath)).toEqual([
      'test-verify-module/node_modules/micromark-extension-gfm-autolink-literal',
      'test-verify-module/node_modules/micromark-extension-gfm-footnote',
      'test-verify-module/node_modules/micromark-extension-gfm-strikethrough',
      'test-verify-module/node_modules/micromark-extension-gfm-table',
      'test-verify-module/node_modules/micromark-extension-gfm-tagfilter',
      'test-verify-module/node_modules/micromark-extension-gfm-task-list-item',
    ])
  })

  test('get with specified export path', () => {
    // micromark's "./stream" export is conditions: {"development": "./dev/stream.js", "default": "./stream.js"}
    copyRealModules(modulesPath, ['micromark'])
    expect(verifyModule('micromark/stream', `${modulesPath}/micromark`)).toEqual(['test-verify-module/node_modules/micromark/stream.js'])
  })

  test('get with an export path that is a plain file', () => {
    mkdirSync(`${modulesPath}/plain/lib`, { recursive: true })
    writeFileSync(`${modulesPath}/plain/package.json`, JSON.stringify({ name: 'plain', exports: { './core': './lib/core.js' } }))
    writeFileSync(`${modulesPath}/plain/lib/core.js`, 'export default 1\n')
    expect(verifyModule('plain/core', `${modulesPath}/plain`)).toEqual(['test-verify-module/node_modules/plain/lib/core.js'])
  })
})
