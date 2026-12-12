import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

import { locateInRelease, LocateError, readReceipt } from './locate-core.mjs'

const [releaseDirectory, file, lineText, columnText] = process.argv.slice(2)
if (!releaseDirectory || !file) {
  throw new Error('用法：npm run locate-proof -- <印次目录> <发布脚本相对路径> <行> <列>')
}

try {
  const located = await locateInRelease(releaseDirectory, file, Number(lineText), Number(columnText))
  console.log(JSON.stringify({
    edition: located.edition,
    source: located.source,
    line: located.line,
    column: located.column,
  }))
} catch (error) {
  if (!(error instanceof LocateError)) throw error
  // 回执能读到就补上印次，方便维护端判断是不是私有调试资料缺失。
  const edition = await readReceipt(resolve(releaseDirectory))
    .then(({ receipt }) => receipt.edition)
    .catch(() => null)
  throw new Error(edition ? `${error.message}（印次 ${edition}）` : error.message)
}
