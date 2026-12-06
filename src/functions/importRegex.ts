/**
 * Get the regex for detecting ES6 import statements. export and import must be whole words, so prose such as
 * "types exported from `index.d.ts`" in a comment isn't read as an import, and neither is a JSDoc
 * `@import {Type} from 'module'`.
 */
export const importRegex = (): RegExp => /(:?\bexport|(?<!@)\bimport)\b\(?(:?\s*[*a-zA-Z0-9{}\s-_,/]+\s*from\s*)?['`"](.+)['`"]\)?/g
