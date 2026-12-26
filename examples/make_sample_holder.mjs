/**
 * Zero-dependency sample: build a tapered beaker-holder STL in pure Node and
 * run dsh-cad-workbench's own QA + 2x2 preview renderer on it.
 *
 * Run from the repo root:
 *   node examples/make_sample_holder.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { checkStl } from '../lib/stl.js'
import { renderStlToPng } from '../lib/raster.js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const N = 96

// Closed cross-section in (radius, z) mm, revolved 360° around Z (counter-clockwise profile):
// round flange Ø76 x 8 mm, cup tapering from Ø47.2 (top) to Ø41 (bottom) — ~4° per side.
const profile = [
  [20.5, 0],
  [38.0, 0],
  [38.0, 8],
  [23.9, 8],
  [26.5, 44],
  [23.6, 44],
]

const tris = []
const push = (a, b, c) => tris.push(...a, ...b, ...c)
const at = (j, i) => {
  const [r, z] = profile[j % profile.length]
  const t = (2 * Math.PI * i) / N
  return [r * Math.cos(t), r * Math.sin(t), z]
}
for (let j = 0; j < profile.length; j++) {
  for (let i = 0; i < N; i++) {
    const a = at(j, i), b = at(j, i + 1), c = at(j + 1, i + 1), d = at(j + 1, i)
    push(a, c, b)
    push(a, d, c)
  }
}

const buf = Buffer.alloc(84 + (tris.length / 9) * 50)
buf.write('dsh-cad-workbench sample holder (Ø76 flange, Ø47.2->Ø41 cup, H44)', 0)
buf.writeUInt32LE(tris.length / 9, 80)
for (let i = 0; i < tris.length / 9; i++) {
  const o = i * 9, off = 84 + i * 50
  const [ax, ay, az, bx, by, bz, cx, cy, cz] = tris.slice(o, o + 9)
  const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
  const l = Math.hypot(nx, ny, nz) || 1
  buf.writeFloatLE(nx / l, off)
  buf.writeFloatLE(ny / l, off + 4)
  buf.writeFloatLE(nz / l, off + 8)
  for (let k = 0; k < 9; k++) buf.writeFloatLE(tris[o + k], off + 12 + k * 4)
}

const outDir = path.join(ROOT, 'examples')
const stlPath = path.join(outDir, 'sample_holder.stl')
fs.mkdirSync(outDir, { recursive: true })
fs.writeFileSync(stlPath, buf)

const report = checkStl(stlPath, { planes: [8, 26, 44].map(at => ({ axis: 'z', at })) })
if (!report.watertight || report.edges.components !== 1) {
  throw new Error('sample STL is not a single watertight body: ' + JSON.stringify(report.edges))
}
const pngPath = path.join(ROOT, 'docs', 'sample_preview.png')
renderStlToPng(stlPath, pngPath, { cell: 560, sectionZ: [26] })

console.log(`sample: ${stlPath}`)
console.log(`triangles: ${report.triangles}  watertight: ${report.watertight}  volume: ${report.volume} cm³`)
for (const s of report.slices) {
  console.log(`slice z=${s.at}: ${s.loops.map(l => `Ø${l.diameter.min}–${l.diameter.max}`).join(', ')}`)
}
console.log(`preview: ${pngPath}`)
