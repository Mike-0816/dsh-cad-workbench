/**
 * Dependency-free STL reader, mesh QA and plane slicing.
 * All lengths are in file units (STL has no unit; slicers assume mm).
 */
import fs from 'node:fs'

/** Parse binary or ASCII STL into a Float64Array of 9 numbers per triangle. */
export function parseStlFile(file) {
  const buf = fs.readFileSync(file)
  return parseStl(buf)
}

export function parseStl(buf) {
  if (buf.length >= 84) {
    const n = buf.readUInt32LE(80)
    if (n > 0 && buf.length === 84 + n * 50) {
      const t = new Float64Array(n * 9)
      for (let i = 0; i < n; i++) {
        const off = 84 + i * 50 + 12
        for (let k = 0; k < 9; k++) t[i * 9 + k] = buf.readFloatLE(off + k * 4)
      }
      return t
    }
  }
  const s = buf.toString('utf8')
  const re = /vertex\s+([-+0-9.eE]+)\s+([-+0-9.eE]+)\s+([-+0-9.eE]+)/g
  const vals = []
  let m
  while ((m = re.exec(s))) vals.push(+m[1], +m[2], +m[3])
  if (vals.length === 0 || vals.length % 9 !== 0) throw new Error('Not a valid STL file')
  return Float64Array.from(vals)
}

const q = (v, p = 1e4) => Math.round(v * p) / p

function vertKey(x, y, z) {
  return `${q(x)}|${q(y)}|${q(z)}`
}

function triStats(tris) {
  const n = tris.length / 9
  const min = [Infinity, Infinity, Infinity]
  const max = [-Infinity, -Infinity, -Infinity]
  let area = 0
  let vol = 0
  for (let i = 0; i < n; i++) {
    const o = i * 9
    const ax = tris[o], ay = tris[o + 1], az = tris[o + 2]
    const bx = tris[o + 3], by = tris[o + 4], bz = tris[o + 5]
    const cx = tris[o + 6], cy = tris[o + 7], cz = tris[o + 8]
    for (const [x, y, z] of [[ax, ay, az], [bx, by, bz], [cx, cy, cz]]) {
      if (x < min[0]) min[0] = x
      if (y < min[1]) min[1] = y
      if (z < min[2]) min[2] = z
      if (x > max[0]) max[0] = x
      if (y > max[1]) max[1] = y
      if (z > max[2]) max[2] = z
    }
    const ux = bx - ax, uy = by - ay, uz = bz - az
    const vx = cx - ax, vy = cy - ay, vz = cz - az
    const nx = uy * vz - uz * vy
    const ny = uz * vx - ux * vz
    const nz = ux * vy - uy * vx
    area += Math.hypot(nx, ny, nz) / 2
    vol += (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6
  }
  return { n, min, max, area, vol }
}

/** Topology: watertight test, open / non-manifold edges, connected bodies. */
function topology(tris) {
  const n = tris.length / 9
  const edges = new Map()
  const vid = new Map()
  const parent = []
  let next = 0
  const idOf = (k) => {
    let v = vid.get(k)
    if (v === undefined) { v = next++; vid.set(k, v); parent.push(v) }
    return v
  }
  const find = (a) => { while (parent[a] !== a) { parent[a] = parent[parent[a]]; a = parent[a] } return a }
  const union = (a, b) => { a = find(a); b = find(b); if (a !== b) parent[a] = b }
  for (let i = 0; i < n; i++) {
    const o = i * 9
    const ks = []
    for (let j = 0; j < 3; j++) ks.push(vertKey(tris[o + j * 3], tris[o + j * 3 + 1], tris[o + j * 3 + 2]))
    const ids = ks.map(idOf)
    union(ids[0], ids[1]); union(ids[1], ids[2])
    for (let j = 0; j < 3; j++) {
      const a = ks[j], b = ks[(j + 1) % 3]
      const key = a < b ? a + '#' + b : b + '#' + a
      edges.set(key, (edges.get(key) || 0) + 1)
    }
  }
  let open = 0, nonmanifold = 0, closed = 0
  for (const c of edges.values()) {
    if (c === 2) closed++
    else if (c === 1) open++
    else nonmanifold++
  }
  const roots = new Set()
  for (let i = 0; i < parent.length; i++) roots.add(find(i))
  return { edges: edges.size, closedEdges: closed, openEdges: open, nonManifoldEdges: nonmanifold, components: roots.size }
}

function zLevels(tris, maxEntries = 40) {
  const m = new Map()
  const n = tris.length / 9
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < 3; j++) {
      const z = q(tris[i * 9 + j * 3 + 2], 100) / 100
      m.set(z, (m.get(z) || 0) + 1)
    }
  }
  const arr = [...m.entries()].map(([z, count]) => ({ z, count })).sort((a, b) => a.z - b.z)
  return arr.length <= maxEntries ? arr : arr.slice(0, maxEntries)
}

/**
 * Slice the mesh with a plane perpendicular to an axis and chain the segments
 * into closed loops. Each loop reports its centre, radius range and area.
 * @param {Float64Array} tris
 * @param {0|1|2} axis 0=x 1=y 2=z
 * @param {number} at plane coordinate
 */
export function sliceLoops(tris, axis = 2, at = 0) {
  const n = tris.length / 9
  const ia = axis
  const ib = (axis + 1) % 3
  const ic = (axis + 2) % 3
  const P = (i, k) => tris[i * 9 + k]
  const segs = []
  for (let i = 0; i < n; i++) {
    const o = i * 9
    const v = [[P(i, 0), P(i, 1), P(i, 2)], [P(i, 3), P(i, 4), P(i, 5)], [P(i, 6), P(i, 7), P(i, 8)]]
    const a = [v[0][ia] - at, v[1][ia] - at, v[2][ia] - at]
    if ((a[0] > 0 && a[1] > 0 && a[2] > 0) || (a[0] < 0 && a[1] < 0 && a[2] < 0)) continue
    if (a[0] === 0 && a[1] === 0 && a[2] === 0) continue
    const pts = []
    for (let e = 0; e < 3; e++) {
      const p = v[e], r = v[(e + 1) % 3]
      const ap = a[e], aq = a[(e + 1) % 3]
      if (ap === 0) { pts.push([p[ib], p[ic]]); continue }
      if ((ap < 0 && aq > 0) || (ap > 0 && aq < 0)) {
        const tpos = ap / (ap - aq)
        pts.push([p[ib] + tpos * (r[ib] - p[ib]), p[ic] + tpos * (r[ic] - p[ic])])
      }
    }
    if (pts.length >= 2) segs.push([pts[0], pts[pts.length - 1]])
  }
  // chain segments
  const keyOf = (p) => `${q(p[0], 1e3)}|${q(p[1], 1e3)}`
  const adj = new Map()
  segs.forEach((s, i) => {
    for (const p of s) {
      const k = keyOf(p)
      const a = adj.get(k) || []
      a.push(i)
      adj.set(k, a)
    }
  })
  const used = new Array(segs.length).fill(false)
  const loops = []
  for (let i = 0; i < segs.length; i++) {
    if (used[i]) continue
    const pts = []
    let cur = i
    let endK = keyOf(segs[i][1])
    const startK = keyOf(segs[i][0])
    used[i] = true
    pts.push(segs[i][0], segs[i][1])
    for (let guard = 0; guard < segs.length + 5; guard++) {
      if (endK === startK) break
      const nb = adj.get(endK) || []
      let k2 = -1
      for (const j of nb) if (!used[j]) { k2 = j; break }
      if (k2 < 0) break
      used[k2] = true
      const s = segs[k2]
      const other = keyOf(s[0]) === endK ? s[1] : s[0]
      pts.push(other)
      endK = keyOf(other)
    }
    if (pts.length < 3) continue
    let area2 = 0, cx = 0, cy = 0
    let mx = 0, my = 0
    for (let j = 0; j < pts.length; j++) {
      const p = pts[j], pn = pts[(j + 1) % pts.length]
      const cr = p[0] * pn[1] - pn[0] * p[1]
      area2 += cr
      cx += (p[0] + pn[0]) * cr
      cy += (p[1] + pn[1]) * cr
      mx += p[0]; my += p[1]
    }
    if (Math.abs(area2) > 1e-9) {
      cx /= 3 * area2; cy /= 3 * area2
    } else {
      cx = mx / pts.length; cy = my / pts.length
    }
    let rmin = Infinity, rmax = 0
    for (const p of pts) {
      const r = Math.hypot(p[0] - cx, p[1] - cy)
      if (r < rmin) rmin = r
      if (r > rmax) rmax = r
    }
    loops.push({
      points: pts.length,
      center: [q(cx, 1e3), q(cy, 1e3)],
      radius: { min: q(rmin, 1e3), max: q(rmax, 1e3) },
      diameter: { min: q(2 * rmin, 1e3), max: q(2 * rmax, 1e3) },
      area: q(Math.abs(area2) / 2, 1e2),
    })
  }
  loops.sort((a, b) => b.area - a.area)
  return loops
}

/**
 * Full QA report.
 * @param {string} file
 * @param {{ planes?: Array<{axis?: 'x'|'y'|'z'|0|1|2, at: number}>, zHistogram?: boolean }} opts
 */
export function checkStl(file, opts = {}) {
  const tris = parseStlFile(file)
  const st = triStats(tris)
  const topo = topology(tris)
  const report = {
    file,
    triangles: st.n,
    bbox: { min: st.min.map(v => q(v, 1e3)), max: st.max.map(v => q(v, 1e3)),
            size: [q(st.max[0] - st.min[0], 1e3), q(st.max[1] - st.min[1], 1e3), q(st.max[2] - st.min[2], 1e3)] },
    volume: q(Math.abs(st.vol) / 1000, 1000),   // cm3 (file in mm)
    volumeMm3: q(Math.abs(st.vol), 1),
    surfaceAreaMm2: q(st.area, 1),
    watertight: topo.openEdges === 0 && topo.nonManifoldEdges === 0 && topo.closedEdges > 0,
    edges: topo,
  }
  if (opts.zHistogram !== false) report.zLevels = zLevels(tris)
  const planes = opts.planes || []
  if (planes.length) {
    const axName = ['x', 'y', 'z']
    report.slices = planes.map(pl => {
      const axis = typeof pl.axis === 'number' ? pl.axis : axName.indexOf(pl.axis || 'z')
      if (axis < 0 || axis > 2) throw new Error('plane axis must be x, y or z')
      const loops = sliceLoops(tris, axis, pl.at)
      return { axis: axName[axis], at: pl.at, loops }
    })
  }
  return report
}
