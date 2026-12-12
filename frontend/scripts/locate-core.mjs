import { createHash } from 'node:crypto'
import { readFile, stat } from 'node:fs/promises'
import { SourceMap } from 'node:module'
import { join, resolve } from 'node:path'

/**
 * 维护端定位核心。`locate-proof.mjs` 与值班诊断共用这一入口，
 * 保证「从故障单调用交付定位」和手工执行命令得到同一份核对结果。
 */

export class LocateError extends Error {
  constructor(message, code = 'LOCATE_FAILED') {
    super(message)
    this.name = 'LocateError'
    this.code = code
  }
}

export function isPrivateUnavailable(error) {
  return error?.code === 'PRIVATE_MAP_UNAVAILABLE'
}

async function readJson(path) {
  let raw
  try {
    raw = await readFile(path, 'utf8')
  } catch (error) {
    if (error?.code === 'ENOENT') {
      throw new LocateError('这次签发的私有调试资料不可用', 'PRIVATE_MAP_UNAVAILABLE')
    }
    throw error
  }
  try {
    return JSON.parse(raw)
  } catch {
    throw new LocateError('签发回执不是有效的 JSON', 'INVALID_RECEIPT')
  }
}

const sha256 = data => createHash('sha256').update(data).digest('hex')

/**
 * 读取某个印次的签发回执。
 * 私有目录被移走 / 未挂载时抛 PRIVATE_MAP_UNAVAILABLE，绝不回退到别的印次。
 */
export async function readReceipt(releaseDirectory) {
  const root = resolve(releaseDirectory)
  let info
  try {
    info = await stat(root)
  } catch (error) {
    if (error?.code === 'ENOENT') {
      throw new LocateError('找不到这次签发的交付目录', 'EDITION_MISSING')
    }
    throw error
  }
  if (!info.isDirectory()) throw new LocateError('这次签发的交付路径不是目录', 'EDITION_MISSING')

  const receipt = await readJson(join(root, 'private', 'receipt.json'))
  if (!receipt || typeof receipt !== 'object') {
    throw new LocateError('签发回执内容不完整', 'INVALID_RECEIPT')
  }
  if (typeof receipt.edition !== 'string' || !Array.isArray(receipt.deployed) || !Array.isArray(receipt.maps)) {
    throw new LocateError('签发回执内容不完整', 'INVALID_RECEIPT')
  }
  return { root, receipt }
}

/** 该印次的私有调试资料当前是否取得到。 */
export async function releaseAvailability(releaseDirectory) {
  const root = resolve(releaseDirectory)
  try {
    await stat(root)
  } catch {
    return { edition: null, state: 'missing', publicAvailable: false, privateAvailable: false }
  }
  let privateAvailable = true
  try {
    await stat(join(root, 'private', 'receipt.json'))
  } catch {
    privateAvailable = false
  }
  let publicAvailable = true
  try {
    await stat(join(root, 'public'))
  } catch {
    publicAvailable = false
  }
  return {
    edition: null,
    state: privateAvailable ? 'ready' : publicAvailable ? 'private-unavailable' : 'missing',
    publicAvailable,
    privateAvailable,
  }
}

export function validateReleaseFile(file) {
  if (typeof file !== 'string' || file.includes('..') || !/^assets\/[A-Za-z0-9_.-]+\.js$/.test(file)) {
    throw new LocateError('无效的发布脚本路径', 'INVALID_SCRIPT_PATH')
  }
  return file
}

/**
 * 按签发回执核对公开脚本与私有调试资料，并定位到源码。
 * 返回的 edition 始终来自回执，调用方必须再和故障单上的印次比一次。
 */
export async function locateInRelease(releaseDirectory, file, line, column) {
  if (!Number.isSafeInteger(line) || line < 1 || !Number.isSafeInteger(column) || column < 1) {
    throw new LocateError('定位行列必须是正整数', 'INVALID_LOCATION')
  }
  validateReleaseFile(file)

  const { root, receipt } = await readReceipt(releaseDirectory)
  const deployed = receipt.deployed.find(entry => entry?.path === file)
  const mapping = receipt.maps.find(entry => entry?.path === `${file}.map`)
  if (!deployed || !mapping) throw new LocateError('这次签发没有该脚本或其调试资料', 'SCRIPT_NOT_ISSUED')

  let script
  let map
  try {
    ;[script, map] = await Promise.all([
      readFile(join(root, 'public', deployed.path)),
      readFile(join(root, 'private', mapping.path)),
    ])
  } catch (error) {
    if (error?.code === 'ENOENT') {
      throw new LocateError('这次签发的私有调试资料不可用', 'PRIVATE_MAP_UNAVAILABLE')
    }
    throw error
  }

  if (sha256(script) !== deployed.sha256) {
    throw new LocateError('印制产物与签发回执不符', 'PROOF_MISMATCH')
  }
  if (sha256(map) !== mapping.sha256) {
    throw new LocateError('私有调试资料与签发回执不符', 'PROOF_MISMATCH')
  }

  let located
  try {
    located = new SourceMap(JSON.parse(map.toString('utf8'))).findEntry(line - 1, column - 1)
  } catch {
    throw new LocateError('私有调试资料无法解析', 'INVALID_SOURCE_MAP')
  }
  if (!located?.originalSource) throw new LocateError('这处位置没有对应源文件', 'NO_SOURCE')

  return {
    edition: receipt.edition,
    source: located.originalSource,
    line: located.originalLine + 1,
    column: located.originalColumn + 1,
    script: file,
    scriptSha256: deployed.sha256,
    mapSha256: mapping.sha256,
  }
}
