/** Tiny orthographic software renderer (z-buffer + Lambert) for STL previews. */
import fs from 'node:fs'
import { parseStlFile } from './stl.js'
import { encodePng } from './png.js'

const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l] }
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]

export function viewBases() {
  const iso = (() => {
    const elev = 30 * Math.PI / 180, azim = -55 * Math.PI / 180
    const e3 = norm([Math.cos(elev) * Math.cos(azim), Math.cos(elev) * Math.sin(azim), Math.sin(elev)])
    const e1 = norm(cross([0, 0, 1], e3))
    const e2 = cross(e3, e1)
    return { e1, e2, e3 }
  })()
  return [
    { name: 'top (looking down -Z)', e1: [1, 0, 0], e2: [0, 1, 0], e3: [0, 0, 1] },
    { name: 'front (looking from -Y)', e1: [1, 0, 0], e2: [0, 0, 1], e3: [0, -1, 0] },
    { name: 'right (looking from +X)', e1: [0, -1, 0], e2: [0, 0, 1], e3: [1, 0, 0] },
    { name: 'isometric', ...iso },
  ]
}

function renderOne(tris, basis, cell) {
  const { e1, e2, e3 } = basis
  const n = tris.length / 9
  let umin = Infinity, umax = -Infinity, vmin = Infinity, vmax = -Infinity
  const u = new Float64Array(tris.length / 3)
  const v = new Float64Array(tris.length / 3)
  const w = new Float64Array(tris.length / 3)
  for (let i = 0; i < tris.length; i += 3) {
    const x = tris[i], y = tris[i + 1], z = tris[i + 2]
    const uu = x * e1[0] + y * e1[1] + z * e1[2]
    const vv = x * e2[0] + y * e2[1] + z * e2[2]
    const ww = x * e3[0] + y * e3[1] + z * e3[2]
    const k = i / 3
    u[k] = uu; v[k] = vv; w[k] = ww
    if (uu < umin) umin = uu
    if (uu > umax) umax = uu
    if (vv < vmin) vmin = vv
    if (vv > vmax) vmax = vv
  }
  const margin = Math.round(cell * 0.06)
  const spanU = Math.max(umax - umin, 1e-6), spanV = Math.max(vmax - vmin, 1e-6)
  const s = Math.min((cell - 2 * margin) / spanU, (cell - 2 * margin) / spanV)
  const cu = (umin + umax) / 2, cv = (vmin + vmax) / 2
  const toPix = (uu, vv) => [cell / 2 + (uu - cu) * s, cell / 2 - (vv - cv) * s]

  const rgb = Buffer.alloc(cell * cell * 3, 255)
  for (let i = 0; i < cell * cell * 3; i++) rgb[i] = i % 3 === 0 ? 250 : i % 3 === 1 ? 251 : 252
  const zbuf = new Float32Array(cell * cell).fill(-Infinity)
  const L = norm([0.35, -0.45, 0.82])
  const base = [150, 176, 205]

  for (let t = 0; t < n; t++) {
    const i0 = t * 9, i1 = i0 + 3, i2 = i0 + 6
    const k0 = i0 / 3, k1 = i1 / 3, k2 = i2 / 3
    const [x0, y0] = toPix(u[k0], v[k0])
    const [x1, y1] = toPix(u[k1], v[k1])
    const [x2, y2] = toPix(u[k2], v[k2])
    const d0 = w[k0], d1 = w[k1], d2 = w[k2]
    const den = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2)
    if (Math.abs(den) < 1e-12) continue
    // face normal from world coordinates
    const ax = tris[i0], ay = tris[i0 + 1], az = tris[i0 + 2]
    const bxx = tris[i1], byy = tris[i1 + 1], bzz = tris[i1 + 2]
    const cxx = tris[i2], cyy = tris[i2 + 1], czz = tris[i2 + 2]
    const ux = bxx - ax, uy = byy - ay, uz = bzz - az
    const vx = cxx - ax, vy = cyy - ay, vz = czz - az
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx
    const nl = Math.hypot(nx, ny, nz) || 1
    nx /= nl; ny /= nl; nz /= nl
    const lam = Math.abs(nx * L[0] + ny * L[1] + nz * L[2])
    const shade = 0.46 + 0.54 * lam
    const cr = Math.min(255, Math.round(base[0] * shade))
    const cg = Math.min(255, Math.round(base[1] * shade))
    const cb = Math.min(255, Math.round(base[2] * shade))
    const minx = Math.max(0, Math.floor(Math.min(x0, x1, x2)))
    const maxx = Math.min(cell - 1, Math.ceil(Math.max(x0, x1, x2)))
    const miny = Math.max(0, Math.floor(Math.min(y0, y1, y2)))
    const maxy = Math.min(cell - 1, Math.ceil(Math.max(y0, y1, y2)))
    for (let py = miny; py <= maxy; py++) {
      const yy = py + 0.5
      for (let px = minx; px <= maxx; px++) {
        const xx = px + 0.5
        const a = ((y1 - y2) * (xx - x2) + (x2 - x1) * (yy - y2)) / den
        const b = ((y2 - y0) * (xx - x2) + (x0 - x2) * (yy - y2)) / den
        const c = 1 - a - b
        if (a < -1e-7 || b < -1e-7 || c < -1e-7) continue
        const d = a * d0 + b * d1 + c * d2
        const zi = py * cell + px
        if (d > zbuf[zi]) {
          zbuf[zi] = d
          const o = zi * 3
          rgb[o] = cr; rgb[o + 1] = cg; rgb[o + 2] = cb
        }
      }
    }
  }
  return { rgb, toPix }
}

function drawPolyline(rgb, cell, pts, color) {
  for (let i = 0; i < pts.length - 1; i++) {
    let [x0, y0] = pts[i], [x1, y1] = pts[i + 1]
    const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 1.5))
    for (let k = 0; k <= steps; k++) {
      const t = k / steps
      const x = Math.round(x0 + (x1 - x0) * t), y = Math.round(y0 + (y1 - y0) * t)
      if (x >= 1 && y >= 1 && x < cell - 1 && y < cell - 1) {
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const o = ((y + dy) * cell + (x + dx)) * 3
          rgb[o] = color[0]; rgb[o + 1] = color[1]; rgb[o + 2] = color[2]
        }
      }
    }
  }
}

/**
 * Render a 2x2 sheet: top, front, right, isometric.
 * @param {string} file STL path
 * @param {{cell?: number, sectionZ?: number[]}} opts sectionZ: draw slice outlines on the top view
 * @returns {{width:number,height:number,rgb:Buffer,views:string[]}}
 */
export function renderStlSheet(file, opts = {}) {
  const tris = parseStlFile(file)
  const cell = opts.cell || 560
  const gap = 10
  const total = cell * 2 + gap * 3
  const out = Buffer.alloc(total * total * 3, 255)
  const bases = viewBases()
  bases.forEach((b, idx) => {
    const { rgb, toPix } = renderOne(tris, b, cell)
    // section overlay on top view
    if (idx === 0 && opts.sectionZ && opts.sectionZ.length) {
      for (const z of opts.sectionZ) {
        for (const pl of slicePolyline(tris, z)) {
          const screen = pl.map(p => toPix(p[0], p[1]))
          drawPolyline(rgb, cell, screen, [220, 38, 38])
        }
      }
    }
    const ox = gap + (idx % 2) * (cell + gap)
    const oy = gap + Math.floor(idx / 2) * (cell + gap)
    for (let y = 0; y < cell; y++) {
      rgb.copy(out, ((oy + y) * total + ox) * 3, y * cell * 3, (y + 1) * cell * 3)
    }
  })
  return { width: total, height: total, rgb: out, views: bases.map(b => b.name) }
}

// helper: all loops as point arrays at a given z
function slicePolyline(tris, z) {
  const n = tris.length / 9
  const segs = []
  for (let i = 0; i < n; i++) {
    const o = i * 9
    const v = [[tris[o], tris[o + 1], tris[o + 2]], [tris[o + 3], tris[o + 4], tris[o + 5]], [tris[o + 6], tris[o + 7], tris[o + 8]]]
    const a = v.map(p => p[2] - z)
    if ((a[0] > 0 && a[1] > 0 && a[2] > 0) || (a[0] < 0 && a[1] < 0 && a[2] < 0)) continue
    const pts = []
    for (let e = 0; e < 3; e++) {
      const p = v[e], r = v[(e + 1) % 3], ap = a[e], aq = a[(e + 1) % 3]
      if (ap === 0) { pts.push([p[0], p[1]]); continue }
      if ((ap < 0 && aq > 0) || (ap > 0 && aq < 0)) {
        const t = ap / (ap - aq)
        pts.push([p[0] + t * (r[0] - p[0]), p[1] + t * (r[1] - p[1])])
      }
    }
    if (pts.length >= 2) segs.push([pts[0], pts[pts.length - 1]])
  }
  const key = p => `${Math.round(p[0] * 1e4)}|${Math.round(p[1] * 1e4)}`
  const adj = new Map()
  segs.forEach((s, i) => { for (const p of s) { const k = key(p); (adj.get(k) || adj.set(k, []).get(k)).push(i) } })
  const used = new Array(segs.length).fill(false)
  const loops = []
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue
    used[i] = true
    let cur = i
    const start = key(segs[i][0]); let end = key(segs[i][1])
    const pts = [segs[i][0], segs[i][1]]
    const guard = segs.length + 5
    for (let g = 0; g < guard; g++) {
      if (end === start) break
      const nb = adj.get(end) || []
      let k = -1
      for (const j of nb) if (!used[j]) { k = j; break }
      if (k < 0) break
      used[k] = true
      const s = segs[k], other = key(s[0]) === end ? s[1] : s[0]
      pts.push(other); end = key(other)
    }
    if (pts.length >= 3) loops.push(pts)
  }
  return loops
}

export function renderStlToPng(file, outFile, opts = {}) {
  const { rgb, width, height, views } = renderStlSheet(file, opts)
  fs.writeFileSync(outFile, encodePng(width, height, rgb))
  return { file: outFile, width, height, views }
}
