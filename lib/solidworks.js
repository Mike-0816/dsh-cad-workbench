/**
 * Open an STL in SolidWorks on Windows (via Python + pywin32 COM) and capture the view.
 *
 * Verified recipe from the source session:
 *   app.LoadFile4(stl, "r", VARIANT(None), err)   -> IModelDoc2 (graphics body import)
 *   doc.ViewDisplayShaded(); doc.ShowNamedView2("*Isometric", 7); doc.ViewZoomtofit2()
 *   doc.SaveBMP(path, 1600, 1200)                  -> properly framed screenshot
 *   doc.Extension.SaveAs(sldprt, 0, 1, VARIANT(None), err, warn)
 * PowerShell 5.1 late binding fails on LoadFile4 (TYPE_E_ELEMENTNOTFOUND), so use pywin32.
 * An STL import is a graphics body: no feature tree, no smart dimensions.
 */
import { spawn, spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { bmpToRgb, encodePng } from './png.js'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const PY_SCRIPT = path.join(HERE, 'solidworks_open.py')

function pythonCandidates() {
  const home = process.env.DSH_HOME || path.join(os.homedir(), '.dsh')
  const bundled = path.join(home, 'dsh-runtimes', 'dsh-primary-runtime', 'dependencies', 'python', 'python.exe')
  const list = []
  if (process.env.CAD_PYTHON) list.push([process.env.CAD_PYTHON])
  list.push(['py', '-3.11'], ['py', '-3'])
  if (fs.existsSync(bundled)) list.push([bundled])
  list.push(['python'], ['python3'])
  return list
}

function findPython() {
  for (const cmd of pythonCandidates()) {
    try {
      const r = spawnSync(cmd[0], [...cmd.slice(1), '-c', 'import win32com.client, pythoncom'], { timeout: 15000, windowsHide: true })
      if (r.status === 0) return cmd
    } catch {}
  }
  return null
}

function activateWindow(title) {
  const t = String(title).replace(/'/g, "''")
  const script = [
    '$ErrorActionPreference = "SilentlyContinue"',
    `$t = '${t}'`,
    '$p = Get-Process SLDWORKS | Where-Object { $_.MainWindowTitle -like ("*" + $t + "*") } | Select-Object -First 1',
    'if (-not $p) { $p = Get-Process SLDWORKS | Where-Object { $_.MainWindowTitle -ne "" } | Select-Object -First 1 }',
    'if ($p) { $ws = New-Object -ComObject WScript.Shell; [void]$ws.AppActivate($p.Id) }',
  ].join('; ')
  try { spawnSync('powershell.exe', ['-NoProfile', '-Command', script], { timeout: 20000, windowsHide: true }) } catch {}
}

export async function openInSolidWorks(stlPath, opts = {}) {
  if (process.platform !== 'win32') return { ok: false, error: 'SolidWorks automation is Windows-only' }
  if (!fs.existsSync(stlPath)) return { ok: false, error: 'STL not found: ' + stlPath }
  const py = findPython()
  if (!py) return { ok: false, error: 'No Python with pywin32 (win32com.client) found. Suggested: pip install pywin32' }

  const dir = path.dirname(stlPath)
  const base = path.basename(stlPath, path.extname(stlPath))
  const stamp = Date.now()
  const bmp = path.join(os.tmpdir(), `cad_sw_${stamp}.bmp`)
  const png = opts.screenshot === false ? null : path.join(dir, `${base}_SolidWorks.png`)
  let sld = null
  if (opts.sldprt !== false) {
    if (opts.sldprtPath) {
      sld = opts.sldprtPath
    } else {
      sld = path.join(dir, `${base}.SLDPRT`)
      if (fs.existsSync(sld)) sld = path.join(dir, `${base}_imported_${stamp}.SLDPRT`)
    }
  }
  const args = [...py.slice(1), PY_SCRIPT, stlPath, bmp, sld || '-']
  const run = await new Promise((resolve) => {
    const child = spawn(py[0], args, { windowsHide: true })
    let stdout = '', stderr = ''
    child.stdout.on('data', d => { stdout += d.toString('utf8') })
    child.stderr.on('data', d => { stderr += d.toString('utf8') })
    const timer = setTimeout(() => { try { child.kill() } catch {} }, opts.timeoutMs || 240000)
    child.on('close', code => { clearTimeout(timer); resolve({ code, stdout, stderr }) })
    child.on('error', e => resolve({ code: -1, stdout, stderr: String(e) }))
  })

  const parsed = {}
  for (const ln of run.stdout.split(/\r?\n/)) {
    const i = ln.indexOf('=')
    if (i > 0) parsed[ln.slice(0, i)] = ln.slice(i + 1)
  }
  const result = {
    ok: run.code === 0 && !!parsed.TITLE,
    title: parsed.TITLE || null,
    screenshot: null,
    sldprt: parsed.SLD_SAVED === 'True' ? parsed.SLD : null,
  }
  if (!result.ok) result.stderrTail = (run.stderr || run.stdout || '').split(/\r?\n/).slice(-6).join('\n').slice(0, 800)
  if (parsed.BMP_OK === 'True' && png) {
    try {
      const { width, height, rgb } = bmpToRgb(fs.readFileSync(bmp))
      fs.writeFileSync(png, encodePng(width, height, rgb))
      result.screenshot = png
    } catch (error) { result.convertError = error instanceof Error ? error.message : String(error) }
  }
  try { fs.unlinkSync(bmp) } catch {}
  if (result.ok) activateWindow(result.title)
  return result
}
