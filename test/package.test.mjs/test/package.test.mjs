/** Guard package metadata and the npm `files` whitelist against missing shipped modules. */
import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'))
assert.ok(Array.isArray(pkg.files) && pkg.files.length > 0, 'package.json must declare a files whitelist')

function escapeRegExp(s) {
  return s.replace(/[.+^${}()|[\]\\]/g, (ch) => '\\' + ch)
}

function matchesPattern(rel, pattern) {
  const norm = pattern.replace(/^\.\//, '').replace(/\/$/, '')
  if (rel === norm || rel.startsWith(norm + '/')) return true
  const body = norm.split('/').map(seg =>
    seg === '**' ? '.*' : escapeRegExp(seg).replace(/\*/g, '[^/]*')
  ).join('/')
  return new RegExp('^' + body + '$').test(rel)
}

const isPublished = (rel) => {
  const norm = rel.split(path.sep).join('/')
  if (norm === 'package.json') return true // npm always includes package.json in the tarball
  return pkg.files.some(p => matchesPattern(norm, p))
}

function walk(dir) {
  const out = []
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name)
    if (e.isDirectory()) out.push(...walk(p))
    else out.push(p)
  }
  return out
}

const jsFiles = [
  ...fs.readdirSync(ROOT).filter(f => f.endsWith('.js')).map(f => path.join(ROOT, f)),
  ...walk(path.join(ROOT, 'lib')).filter(f => f.endsWith('.js')),
]
for (const file of jsFiles) {
  const src = fs.readFileSync(file, 'utf8')
  const relFromRoot = path.relative(ROOT, file).split(path.sep).join('/')
  assert.ok(isPublished(relFromRoot), `runtime JS file not covered by package.json files: ${relFromRoot}`)
  const specs = [...src.matchAll(/(?:from\s+|import\s*\()\s*['"](\.[^'"]+)['"]/g)].map(m => m[1])
  for (const spec of specs) {
    const target = path.resolve(path.dirname(file), spec)
    const relTarget = path.relative(ROOT, target).split(path.sep).join('/')
    assert.ok(fs.existsSync(target), `missing local import ${spec} referenced by ${relFromRoot}`)
    assert.ok(isPublished(relTarget), `import ${spec} from ${relFromRoot} (${relTarget}) is excluded by package.json files`)
  }
}

for (const target of [pkg.main, ...Object.values(pkg.exports || {}).filter(v => typeof v === 'string' && !v.includes('*'))]) {
  const clean = String(target).replace(/^\.\//, '')
  assert.ok(fs.existsSync(path.join(ROOT, clean)), `package target missing on disk: ${clean}`)
  assert.ok(isPublished(clean), `package target excluded by files whitelist: ${clean}`)
}

for (const loc of ['en', 'zh']) {
  const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'locale', `${loc}.json`), 'utf8'))
  assert.ok(data.meta && data.meta.title && data.meta.description, `locale ${loc}.json missing meta fields`)
  assert.ok(fs.existsSync(path.join(ROOT, data.meta.detail)), `locale ${loc}.json detail doc missing: ${data.meta.detail}`)
}
assert.ok(fs.existsSync(path.join(ROOT, 'cordis.patch.yml')), 'cordis.patch.yml missing')

console.log('package ok: files whitelist covers all runtime modules, entry points and locale metadata')
