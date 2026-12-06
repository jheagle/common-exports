import { copyRealModules, countMatches, fileExists, setUp } from 'test-filesystem'
import { mkdirSync, readFileSync } from 'fs'
import { copyResources } from './copyResources'

const tempDir = 'test-copy-resources/'
const modulesPath = `${tempDir}node_modules`
const vendorPath = `${tempDir}external-modules`

setUp.setDefaults(tempDir)

beforeEach(setUp.beforeEach)

afterEach(setUp.afterEach)

describe('copyResources', () => {
  test('configured file will be copied and updateContent applied', () => {
    mkdirSync(modulesPath, { recursive: true })
    copyRealModules(modulesPath, ['vfile'])
    const newPackage = `${vendorPath}/vfile/package.json`
    const newLib = `${vendorPath}/vfile/lib`
    copyResources(`${modulesPath}/vfile`, {
      copyResources: {
        [`${modulesPath}/vfile`]: [
          {
            src: `${modulesPath}/vfile/package.json`,
            dest: newPackage,
            updateContent: (content) => content.replace('\n  "type": "module",', '')
          },
          {
            src: `${modulesPath}/vfile/lib`,
            dest: newLib
          }
        ]
      }
    })
    expect(fileExists(newPackage)).toBeTruthy()
    const updatedContent = readFileSync(newPackage).toString()
    expect(countMatches(updatedContent, '"type": "module",')).toBe(0)
    expect(fileExists(`${newLib}/index.js`)).toBeTruthy()
    expect(fileExists(`${newLib}/minpath.browser.js`)).toBeTruthy()
  })
})
