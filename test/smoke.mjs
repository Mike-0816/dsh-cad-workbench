/** Self-contained smoke test: build a box STL, check it, render it. */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import assert from 'node:assert/strict'
import { checkStl, sliceLoops, parseStl } from '../lib/stl.js'
import { renderStlSheet } from '../lib/raster.js'

function makeBoxStl(sx, sy, sz) {
  const v = [
    [0, 0, 0], [sx, 0, 0], [sx, sy, 0], [0, sy, 0],
    [0, 0, sz], [sx, 0, sz], [sx, sy, sz], [0, sy, sz],
  ]
  const faces = [
    [0, 2, 1], [0, 3, 2],   // bottom (normals down)
    [4, 5, 6], [4, 6, 7],   // top
    [0, 1, 5], [0, 5, 4],
    [1, 2, 6], [1, 6, 5],
    [2, 3, 7], [2, 7, 6],
    [3, 0, 4], [3, 4, 7],
  ]
  const buf = Buffer.alloc(84 + faces.length * 50)
  buf.write('smoke test box', 0)
  buf.writeUInt32LE(faces.length, 80)
  faces.forEach((f, i) => {
    const off = 84 + i * 50
    for (let k = 0; k < 3; k++) {
      const p = v[f[k]]
      buf.writeFloatLE(p[0], off + 12 + k * 12)
      buf.writeFloatLE(p[1], off + 16 + k * 12)
      buf.writeFloatLE(p[2], off + 20 + k * 12)
    }
  })
  return buf
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cadwb-smoke-'))
const box = path.join(tmp, 'box.stl')
fs.writeFileSync(box, makeBoxStl(20, 10, 4))

const r = checkStl(box, { planes: [{ axis: 'z', at: 2 }] })
assert.equal(r.triangles, 12)
assert.equal(r.watertight, true)
assert.equal(r.edges.components, 1)
assert.equal(r.edges.openEdges, 0)
assert.ok(Math.abs(r.volume - 0.8) < 1e-6, 'volume 800 mm³ = 0.8 cm³, got ' + r.volume)
assert.deepEqual(r.bbox.size, [20, 10, 4])
assert.equal(r.slices[0].loops.length, 1)
const loop = r.slices[0].loops[0]
assert.ok(Math.abs(loop.area - 200) < 1e-3, 'slice area 200, got ' + loop.area)
assert.ok(loop.center[0] > 9 && loop.center[0] < 11)

const sheet = renderStlSheet(box, { cell: 200, sectionZ: [2] })
assert.equal(sheet.width, 430)
assert.equal(sheet.rgb.length, 430 * 430 * 3)

console.log('smoke ok: volume', r.volume, 'cm3, watertight', r.watertight, 'loops', r.slices[0].loops.length)
fs.rmSync(tmp, { recursive: true, force: true })
