import { mkdirSync } from 'fs'
import { copyRealModules, setUp } from 'test-filesystem'
import { isCommonModule } from './isCommonModule'

const tempDir = 'test-is-common-module/'
const modulesPath = `${tempDir}node_modules`

setUp.setDefaults(tempDir)

beforeEach(setUp.beforeEach)

afterEach(setUp.afterEach)

describe('isCommonModule', () => {
  test('will detect a non common module', () => {
    mkdirSync(modulesPath, { recursive: true })
    const moduleName = 'unified'
    copyRealModules(modulesPath, [moduleName])
    const moduleInfo = {
      module: moduleName,
      path: `${modulesPath}/${moduleName}`,
      file: `${modulesPath}/${moduleName}/index.js`
    }
    expect(isCommonModule(moduleInfo)).toBeFalsy()
  })

  test('will detect a common module', () => {
    mkdirSync(modulesPath, { recursive: true })
    const moduleName = 'debug'
    copyRealModules(modulesPath, [moduleName])
    const moduleInfo = {
      module: moduleName,
      path: `${modulesPath}/${moduleName}`,
      file: `${modulesPath}/${moduleName}/src/index.js`
    }
    expect(isCommonModule(moduleInfo)).toBeTruthy()
  })

  test('will detect import as non-common module', () => {
    mkdirSync(modulesPath, { recursive: true })
    // A folder inside a package, with no package.json of its own: the file's imports decide
    const modulePath = 'unified/lib'
    copyRealModules(modulesPath, [modulePath])
    const moduleInfo = {
      module: 'unified',
      path: `${modulesPath}/${modulePath}`,
      file: `${modulesPath}/${modulePath}/index.js`
    }
    expect(isCommonModule(moduleInfo)).toBeFalsy()
  })

  test('the package.json nearest the file decides, as in Node', () => {
    // A dual package: "type": "module" at its root, and cjs/package.json saying "type": "commonjs"
    mkdirSync(modulesPath, { recursive: true })
    const moduleName = '@ungap/structured-clone'
    copyRealModules(modulesPath, [moduleName])
    const path = `${modulesPath}/${moduleName}`
    expect(isCommonModule({ path, file: `${path}/cjs/index.js` })).toBeTruthy()
    expect(isCommonModule({ path, file: `${path}/esm/index.js` })).toBeFalsy()
  })
})
