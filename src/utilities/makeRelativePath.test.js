import { makeRelativePath } from './makeRelativePath'

describe('makeRelativePath', () => {
  test('climbs out of the shared folders', () => {
    expect(makeRelativePath('node_modules/vfile/lib/index.js', 'node_modules/unist/index.js')).toBe('../../unist/index.js')
    expect(makeRelativePath('src/main.js', 'src/helpers/value.js')).toBe('./helpers/value.js')
  })

  test('shares whole folders only, not a name\'s start', () => {
    expect(makeRelativePath('node_modules/vfile/lib/index.js', 'node_modules/vfile-message/index.js')).toBe('../../vfile-message/index.js')
  })

  test('keeps a path with nothing shared as it is', () => {
    expect(makeRelativePath('src/main.js', 'lib/value.js')).toBe('lib/value.js')
  })
})
