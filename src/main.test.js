/* eslint-disable no-template-curly-in-string -- fixture source code, the ${...} is meant to stay literal */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'fs'
import { makeCommon } from './main'
import { copyRealModules, setUp } from 'test-filesystem'

const tempDir = 'test-make-common/'
const modulesPath = `${tempDir}node_modules`
const vendorPath = `${tempDir}external-modules`
const srcPath = `${tempDir}src`
const browserPath = `${tempDir}browser`

const mainFileContent = 'import { dependency } from \'test-make-common/src/dependency.mjs\'\n' +
  '\n' +
  '/**\n' +
  ' * Start a new message.\n' +
  ' * @param {string} message\n' +
  ' * @return {string}\n' +
  ' */\n' +
  'export const main = (message = \'\') => {\n' +
  '  const mainMessage = \'Entered main\'\n' +
  '  if (!message) {\n' +
  '    return dependency(mainMessage)\n' +
  '  }\n' +
  '  return message + \' | \' + mainMessage\n' +
  '}\n' +
  '\n' +
  'export default main\n'

const dependencyContent = 'import { main } from \'test-make-common/src/main.mjs\'\n' +
  '\n' +
  '/**\n' +
  ' * Add some text to the incoming message.\n' +
  ' * @param {string} message\n' +
  ' * @return {string}\n' +
  ' */\n' +
  'export const dependency = (message = \'\') => {\n' +
  '  const depMessage = \'Entered dependency\'\n' +
  '  return main(message ? `${message} | ${depMessage}` : depMessage)\n' +
  '}\n' +
  '\n' +
  'export default dependency\n'

setUp.setDefaults(tempDir)

beforeEach(setUp.beforeEach)

afterEach(setUp.afterEach)

/**
 * Every package.json under dir that still declares "type": "module".
 * @param {string} dir
 * @return {Array<string>}
 */
const packageJsonFilesWithEsmType = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const entryPath = `${dir}/${entry.name}`
  if (entry.isDirectory()) {
    return packageJsonFilesWithEsmType(entryPath)
  }
  return entry.name === 'package.json' && JSON.parse(readFileSync(entryPath).toString()).type === 'module' ? [entryPath] : []
})

/**
 * Resolve when the stream finishes, reject on its first error (or an error on any of the other streams given:
 * pipe() doesn't forward errors down the chain). Assertions then run in the test body, where a failure fails the
 * test straight away; an expect() that throws inside a 'finish' callback never reaches done(), so it only shows up
 * as a timeout.
 * @param {stream.Stream} stream
 * @param {...stream.Stream} upstream
 * @return {Promise<void>}
 */
const streamFinished = (stream, ...upstream) => new Promise((resolve, reject) => {
  upstream.forEach(item => item.on('error', reject))
  stream.on('finish', resolve).on('error', reject)
})

/**
 * The packages a set of installed packages needs, from their package.json dependencies, by the names to copy from
 * the project's node_modules (a privately nested one comes along inside its parent's folder).
 * @param {Array<string>} roots
 * @return {Array<string>}
 */
const dependencyTree = roots => {
  const found = new Set()
  const visit = name => {
    if (found.has(name)) {
      return
    }
    found.add(name)
    const { dependencies = {} } = JSON.parse(readFileSync(`node_modules/${name}/package.json`).toString())
    Object.keys(dependencies)
      .filter(dependency => !existsSync(`node_modules/${name}/node_modules/${dependency}`))
      .forEach(visit)
  }
  roots.forEach(visit)
  return Array.from(found).sort()
}

// The unified markdown pipeline: about 85 ES module packages, a few CommonJS ones mixed in (debug, extend), two
// privately nested packages, a scoped dual package (@ungap/structured-clone), conditional exports
// (micromark's development/default), package imports (vfile's #minpath) and imports across branches that import
// each other. It replaced gulp-imagemin (2026-12), whose binary downloaders were unmaintained.
const markdownPackages = ['unified', 'remark-parse', 'remark-gfm', 'remark-rehype', 'rehype-stringify']

const markdownEntry = 'import { readFileSync } from \'fs\'\n' +
  'import { unified } from \'unified\'\n' +
  'import remarkParse from \'remark-parse\'\n' +
  'import remarkGfm from \'remark-gfm\'\n' +
  'import remarkRehype from \'remark-rehype\'\n' +
  'import rehypeStringify from \'rehype-stringify\'\n' +
  '\n' +
  'export const convertedBy = \'CONVERTED_BY\'\n' +
  '\n' +
  'export const sample = () => readFileSync(new URL(\'./gfm.md\', import.meta.url), \'utf8\')\n' +
  '\n' +
  'export const toHtml = markdown => String(\n' +
  '  unified().use(remarkParse).use(remarkGfm).use(remarkRehype).use(rehypeStringify).processSync(markdown)\n' +
  ')\n' +
  '\n' +
  'export default toHtml\n'

describe('makeCommon', () => {
  test('can convert files with circular imports', async () => {
    expect.assertions(2)
    const srcFile = `${srcPath}/main.mjs`
    writeFileSync(srcFile, mainFileContent)
    writeFileSync(`${srcPath}/dependency.mjs`, dependencyContent)
    await streamFinished(makeCommon(srcFile, browserPath))
    expect(existsSync(`${browserPath}/main.js`)).toBeTruthy()
    expect(existsSync(`${browserPath}/dependency.js`)).toBeTruthy()
  })

  test('strips "type": "module" from packages copied next to, not inside, the destination folder', async () => {
    // The shape gulp-imagemin had (gulp-imagemin -> imagemin-mozjpeg -> execa): app imports the ES module package "owner", which
    // is converted next to app (dependencies are written relative to destPath: browser/app/../owner). owner imports
    // the CommonJS "common-dep" from its own private node_modules, so that whole folder is copied wholesale -
    // including an ES module sibling's package.json still saying "type": "module".
    const modules = `${srcPath}/node_modules`
    const privateModules = `${modules}/owner/node_modules`
    for (const dir of [`${modules}/app`, `${privateModules}/common-dep`, `${privateModules}/esm-sibling`]) {
      mkdirSync(dir, { recursive: true })
    }
    writeFileSync(`${modules}/app/package.json`, JSON.stringify({ name: 'app', type: 'module', main: 'index.js' }))
    writeFileSync(`${modules}/app/index.js`, 'import owner from \'owner\'\nexport default owner\n')
    writeFileSync(`${modules}/owner/package.json`, JSON.stringify({ name: 'owner', type: 'module', main: 'index.js' }))
    writeFileSync(`${modules}/owner/index.js`, 'import dep from \'common-dep\'\nexport default dep\n')
    // A require() call is what makes common-exports treat a package as already CommonJS (copied, not converted)
    writeFileSync(`${privateModules}/common-dep/package.json`, JSON.stringify({ name: 'common-dep', main: 'index.js' }))
    writeFileSync(`${privateModules}/common-dep/index.js`, 'module.exports = require(\'./value.js\')\n')
    writeFileSync(`${privateModules}/common-dep/value.js`, 'module.exports = 1\n')
    writeFileSync(`${privateModules}/esm-sibling/package.json`, JSON.stringify({ name: 'esm-sibling', type: 'module' }))
    writeFileSync(`${privateModules}/esm-sibling/index.js`, 'export default 2\n')
    expect.assertions(2)
    await streamFinished(makeCommon(`${modules}/app/index.js`, `${browserPath}/app`))
    expect(existsSync(`${browserPath}/owner/node_modules/esm-sibling/package.json`)).toBeTruthy()
    expect(packageJsonFilesWithEsmType(browserPath)).toEqual([])
  })

  test('converts a real ES module package tree that then runs as CommonJS', async () => {
    mkdirSync(modulesPath, { recursive: true })
    copyRealModules(modulesPath, dependencyTree(markdownPackages))
    const srcFile = `${srcPath}/markdown.mjs`
    writeFileSync(srcFile, markdownEntry)
    expect.assertions(5)
    await streamFinished(makeCommon(srcFile, `${vendorPath}/markdown`, {
      copyResources: {
        [srcFile]: [{ src: 'test-assets/gfm.md', dest: `${vendorPath}/markdown/gfm.md` }]
      },
      customChanges: {
        [srcFile]: [{ updateContent: content => content.replace('CONVERTED_BY', 'common-exports') }]
      }
    }))
    // Every package.json in the output has lost "type": "module", the copied packages' too
    expect(packageJsonFilesWithEsmType(vendorPath)).toEqual([])
    const markdown = require(`../${vendorPath}/markdown/markdown.js`)
    expect(markdown.convertedBy).toBe('common-exports')
    // import.meta.url became a CommonJS equivalent, and the copied resource sits next to the module
    expect(markdown.sample()).toBe(readFileSync('test-assets/gfm.md').toString())
    // The same HTML the original ES modules make (test-assets/gfm.html was written by them)
    expect(markdown.toHtml(markdown.sample())).toBe(readFileSync('test-assets/gfm.html').toString())
    expect(markdown.default).toBe(markdown.toHtml)
  }, 60000)
})
