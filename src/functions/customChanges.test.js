import { copyRealModules, countMatches, setUp } from 'test-filesystem'
import { mkdirSync, readFileSync } from 'fs'
import { customChanges } from './customChanges'

const tempDir = 'test-custom-changes/'
const modulesPath = `${tempDir}node_modules`

setUp.setDefaults(tempDir)

beforeEach(setUp.beforeEach)

afterEach(setUp.afterEach)

describe('customChanges', () => {
  test('configured function will be applied to the content', () => {
    mkdirSync(modulesPath, { recursive: true })
    copyRealModules(modulesPath, ['unified'])
    const updateFile = `${modulesPath}/unified/lib/index.js`
    const updateContent = readFileSync(updateFile).toString()
    const changeContent = 'import { isPlainObject as isPlainObj } from \'is-plain-obj\''
    const changedContent = customChanges(updateFile, updateContent, {
      customChanges: {
        [updateFile]: [
          {
            updateContent: (content) => content.replace(
              'import isPlainObj from \'is-plain-obj\'',
              changeContent
            )
          }
        ]
      }
    })
    expect(countMatches(changedContent, changeContent)).toBe(1)
  })
})
