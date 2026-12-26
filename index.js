/**
 * dsh-cad-workbench — CAD helpers for DeepSeek Harness agents.
 *
 * Tools: cad_check, cad_render, cad_open_solidworks, cad_env
 * Skill: cad-workbench (the session's modeling playbook)
 * Plus one short system-prompt guidance section.
 *
 * @module dsh-cad-workbench
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { loadDefineTool } from './lib/dsh-tools.js'
import { checkStl } from './lib/stl.js'
import { renderStlToPng } from './lib/raster.js'
import { openInSolidWorks } from './lib/solidworks.js'
import { registerSkill } from './skill.js'
import { registerGuidance } from './guidance.js'

export const name = 'dsh-cad-workbench'
export const inject = ['tools', 'skills', 'systemPrompt']

const resolvePath = (p) => (path.isAbsolute(p) ? p : path.resolve(process.cwd(), p))
const text = (value) => [{ type: 'text', text: value }]
const num = (v, d = 2) => typeof v === 'number' ? String(+v.toFixed(d)) : String(v)

function formatCheck(report) {
  const out = []
  out.push(`file: ${report.file}`)
  out.push(`triangles: ${report.triangles}`)
  out.push(`bbox: x ${num(report.bbox.min[0], 2)}..${num(report.bbox.max[0], 2)}  y ${num(report.bbox.min[1], 2)}..${num(report.bbox.max[1], 2)}  z ${num(report.bbox.min[2], 2)}..${num(report.bbox.max[2], 2)}`)
  out.push(`size: ${num(report.bbox.size[0], 2)} × ${num(report.bbox.size[1], 2)} × ${num(report.bbox.size[2], 2)}`)
  out.push(`volume: ${num(report.volume, 2)} cm³ (${report.volumeMm3} mm³)   surface: ${report.surfaceAreaMm2} mm²`)
  out.push(`watertight: ${report.watertight}   bodies: ${report.edges.components}   edges: ${report.edges.edges} (closed ${report.edges.closedEdges}, open ${report.edges.openEdges}, non-manifold ${report.edges.nonManifoldEdges})`)
  if (report.zLevels && report.zLevels.length) {
    out.push(`z-levels (z:vertex count): ${report.zLevels.map(z => `${z.z}:${z.count}`).join('  ')}`)
  }
  for (const s of report.slices || []) {
    out.push(`slice ${s.axis}=${s.at}: ${s.loops.length} loops`)
    const loops = s.loops.slice(0, 14)
    for (const l of loops) {
      out.push(`  loop ${l.points} pts  center (${l.center[0]}, ${l.center[1]})  Ø ${num(l.diameter.min, 2)}–${num(l.diameter.max, 2)} (rms-ish avg Ø ${num((l.diameter.min + l.diameter.max) / 2, 2)})  area ${num(l.area, 0)}`)
    }
    if (s.loops.length > loops.length) out.push(`  … ${s.loops.length - loops.length} smaller loops omitted`)
  }
  return out.join('\n')
}

function pythonCandidates() {
  const home = process.env.DSH_HOME || path.join(os.homedir(), '.dsh')
  const bundled = path.join(home, 'dsh-runtimes', 'dsh-primary-runtime', 'dependencies', 'python', 'python.exe')
  const list = []
  if (process.env.CAD_PYTHON) list.push({ exe: process.env.CAD_PYTHON, args: [] })
  if (process.platform === 'win32' && fs.existsSync(bundled)) list.push({ exe: bundled, args: [] })
  list.push({ exe: 'py', args: ['-3.11'] }, { exe: 'py', args: ['-3'] }, { exe: 'python', args: [] }, { exe: 'python3', args: [] })
  return list
}

function runPython(cmd, code) {
  try {
    const [exe, ...pre] = cmd
    const r = spawnSync(exe, [...pre, '-c', code], { encoding: 'utf8', timeout: 15000, windowsHide: true })
    if (r.status !== 0) return null
    return (r.stdout || '').trim()
  } catch {
    return null
  }
}

function environmentReport() {
  const lines = []
  lines.push(`node: ${process.version}  platform: ${process.platform}  cwd: ${process.cwd()}`)
  lines.push(`DSH_HOME: ${process.env.DSH_HOME || '(unset)'}  DSH_INSTALL_DIR: ${process.env.DSH_INSTALL_DIR || '(unset)'}`)
  const checked = []
  for (const c of pythonCandidates()) {
    const cmd = [c.exe, ...c.args]
    const label = cmd.join(' ')
    if (path.isAbsolute(c.exe) && !fs.existsSync(c.exe)) continue
    const ver = runPython(cmd, 'import sys;print(sys.version.split()[0])')
    if (ver) checked.push({ cmd, label, ver })
    if (checked.length >= 4) break
  }
  if (!checked.length) lines.push('python: none found (use the bundled DSH python path or install Python 3.10+)')
  for (const c of checked) {
    lines.push(`python: ${c.label} → ${c.ver}`)
    const v = runPython(c.cmd, 'import trimesh, numpy; print(trimesh.__version__, numpy.__version__)')
    lines.push(v ? `  trimesh stack: ${v}` : '  trimesh stack: not importable (pip install trimesh manifold3d shapely numpy)')
  }
  lines.push('note: a "Microsoft Store" python stub answers nothing (python --version exits 9009).')
  return lines.join('\n')
}

export async function apply(ctx) {
  const defineTool = await loadDefineTool()

  registerSkill(ctx)
  registerGuidance(ctx)

  ctx.tools.register(defineTool({
    name: 'cad_check',
    description:
      'Verify an STL mesh with pure Node (no dependencies): bounding box, volume, surface area, watertightness, edge topology, connected bodies, z-level histogram, and cross-section loops at any plane (centre, Ø min–max, area). Use before claiming any dimension.',
    parameters: {
      path: { type: 'string', required: true, description: 'Path to an .stl (binary or ASCII). Relative paths resolve from cwd.' },
      planes: {
        type: 'array',
        description: 'Optional cross-section planes, e.g. [{axis:"z", at: 20},{axis:"z", at:40}]. axis defaults to "z".',
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            axis: { type: 'string', enum: ['x', 'y', 'z'] },
            at: { type: 'number', required: true },
          },
        },
      },
      zHistogram: { type: 'boolean', description: 'Include the z-level vertex histogram (default true).' },
    },
    output: { schema: { type: 'string' }, render: (_a, v) => text(v) },
    timeoutMs: 120000,
    isConcurrencySafe: () => true,
    execute(args) {
      try {
        const file = resolvePath(args.path)
        const report = checkStl(file, { planes: args.planes || [], zHistogram: args.zHistogram !== false })
        return formatCheck(report)
      } catch (error) {
        return 'cad_check error: ' + (error instanceof Error ? error.message : String(error))
      }
    },
    presentCall: (args) => ({ card: 'generic', title: 'cad_check ' + String(args && args.path || '') }),
  }))

  ctx.tools.register(defineTool({
    name: 'cad_render',
    description:
      'Render an STL to a 2×2 PNG sheet (top view looking down −Z, front view from −Y, right view from +X, isometric) with a software z-buffer renderer. Optionally overlays red cross-section outlines on the top view at sectionZ heights. Returns the PNG path; open it with the image reader and inspect it.',
    parameters: {
      path: { type: 'string', required: true, description: 'STL path.' },
      out: { type: 'string', description: 'Output PNG path (default: <stl dir>/<stl base>_preview.png).' },
      cell: { type: 'integer', description: 'Pixel size of one cell (default 480; image is 2×2 cells).' },
      sectionZ: {
        type: 'array',
        description: 'Optional z heights to outline as red section loops on the top view.',
        items: { type: 'number' },
      },
    },
    output: { schema: { type: 'string' }, render: (_a, v) => text(v) },
    timeoutMs: 180000,
    isConcurrencySafe: () => true,
    execute(args) {
      try {
        const file = resolvePath(args.path)
        const out = args.out ? resolvePath(args.out) : path.join(path.dirname(file), path.basename(file, path.extname(file)) + '_preview.png')
        const cell = Math.max(200, Math.min(800, args.cell || 480))
        const res = renderStlToPng(file, out, { cell, sectionZ: args.sectionZ || [] })
        return [
          `rendered: ${res.file}`,
          `size: ${res.width} × ${res.height} px`,
          `panels: top-left = ${res.views[0]}; top-right = ${res.views[1]}; bottom-left = ${res.views[2]}; bottom-right = ${res.views[3]}`,
          args.sectionZ && args.sectionZ.length ? `red section outlines on top view at z = ${args.sectionZ.join(', ')}` : '',
          'Next: open this PNG with the image reader and look at it before delivering.',
        ].filter(Boolean).join('\n')
      } catch (error) {
        return 'cad_render error: ' + (error instanceof Error ? error.message : String(error))
      }
    },
    presentCall: (args) => ({ card: 'generic', title: 'cad_render ' + String(args && args.path || '') }),
  }))

  ctx.tools.register(defineTool({
    name: 'cad_open_solidworks',
    description:
      'Windows only. Open an STL in SolidWorks through COM (launching it if needed), switch to shaded isometric, zoom to fit, save a PNG screenshot (<name>_SolidWorks.png) and a .SLDPRT copy, and bring the window to front. Needs a Python with pywin32 (win32com) on PATH or CAD_PYTHON. An imported STL is a graphics body: no feature tree / smart dimensions; if the viewport shows only a corner, press F in SolidWorks.',
    parameters: {
      path: { type: 'string', required: true, description: 'STL path to open.' },
      screenshot: { type: 'boolean', description: 'Save a PNG screenshot (default true).' },
      sldprt: { type: 'boolean', description: 'Save a .SLDPRT next to the STL (default true).' },
      timeoutMs: { type: 'integer', description: 'Timeout in ms for the SolidWorks automation (default 240000).' },
    },
    output: { schema: { type: 'string' }, render: (_a, v) => text(v) },
    timeoutMs: 300000,
    isConcurrencySafe: () => false,
    async execute(args) {
      try {
        const file = resolvePath(args.path)
        const res = await openInSolidWorks(file, { screenshot: args.screenshot !== false, sldprt: args.sldprt !== false, timeoutMs: args.timeoutMs || 240000 })
        if (!res.ok) return 'cad_open_solidworks failed: ' + JSON.stringify(res)
        return [
          `opened in SolidWorks: ${res.title}`,
          res.screenshot ? `screenshot: ${res.screenshot}` : 'screenshot: (not saved)',
          res.sldprt ? `sldprt: ${res.sldprt}` : 'sldprt: (not saved or SaveAs returned false)',
          res.stderrTail ? 'stderr tail: ' + res.stderrTail.slice(0, 400) : '',
          'The window was brought to front. If only part of the model is visible, press F in SolidWorks.',
        ].filter(Boolean).join('\n')
      } catch (error) {
        return 'cad_open_solidworks error: ' + (error instanceof Error ? error.message : String(error))
      }
    },
    presentCall: (args) => ({ card: 'generic', title: 'cad_open_solidworks ' + String(args && args.path || '') }),
  }))

  ctx.tools.register(defineTool({
    name: 'cad_env',
    description: 'Report which local Python interpreters exist and whether the trimesh / numpy modeling stack is importable; plus OS and DSH paths. Call before choosing how to build an STL.',
    parameters: {},
    output: { schema: { type: 'string' }, render: (_a, v) => text(v) },
    timeoutMs: 60000,
    isConcurrencySafe: () => true,
    execute() {
      try { return environmentReport() } catch (error) { return 'cad_env error: ' + String(error) }
    },
    presentCall: () => ({ card: 'generic', title: 'cad_env' }),
  }))
}
