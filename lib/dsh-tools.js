/**
 * Resolve `defineTool` from the running DeepSeek Harness installation.
 *
 * A profile-installed bundle has no node_modules of its own, so a bare
 * `import '@deepseek-ai/dsh-tools'` fails there. Resolving from
 * `DSH_INSTALL_DIR` keeps the bundle dependency-free and always pairs it with
 * the exact Harness build that is running.
 */
import { createRequire } from 'node:module'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

let cached
let pending

function anchors() {
  const list = []
  if (process.env.DSH_INSTALL_DIR) list.push(process.env.DSH_INSTALL_DIR)
  // Desktop layout: <install>/resources/app.asar/dsh/node_modules/@deepseek-ai/dsh
  if (process.execPath) {
    list.push(path.join(path.dirname(process.execPath), 'resources', 'app.asar', 'dsh', 'node_modules', '@deepseek-ai', 'dsh'))
  }
  return [...new Set(list)]
}

async function resolve() {
  const errors = []
  for (const anchor of anchors()) {
    try {
      const require = createRequire(path.join(anchor, 'package.json'))
      const entry = require.resolve('@deepseek-ai/dsh-tools')
      const mod = await import(pathToFileURL(entry).href)
      if (typeof mod.defineTool !== 'function') {
        errors.push(`${anchor}: defineTool is not exported`)
        continue
      }
      return mod.defineTool
    } catch (error) {
      errors.push(`${anchor}: ${error instanceof Error ? error.message : String(error)}`)
    }
  }
  throw new Error(`Cannot load @deepseek-ai/dsh-tools from the DSH installation. ${errors.join(' | ')}`)
}

export function loadDefineTool() {
  if (cached) return Promise.resolve(cached)
  if (!pending) {
    pending = resolve().then(value => {
      cached = value
      return value
    }, error => {
      pending = undefined
      throw error
    })
  }
  return pending
}
