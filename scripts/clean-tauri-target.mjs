import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const pkgPath = path.join(rootDir, 'package.json')
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'))
const version = String(pkg.version || '').trim()

const targetDir = path.join(rootDir, 'src-tauri', 'target')
const debugDir = path.join(targetDir, 'debug')
const releaseDir = path.join(targetDir, 'release')
const nsisBundleDir = path.join(releaseDir, 'bundle', 'nsis')

function getDirSizeBytes(dirPath) {
  if (!fs.existsSync(dirPath)) return 0
  let total = 0
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const fullPath = path.join(dirPath, entry.name)
    if (entry.isDirectory()) {
      total += getDirSizeBytes(fullPath)
    } else if (entry.isFile()) {
      total += fs.statSync(fullPath).size
    }
  }
  return total
}

function removePath(targetPath) {
  if (!fs.existsSync(targetPath)) return false
  fs.rmSync(targetPath, { recursive: true, force: true })
  return true
}

let removedCount = 0

if (removePath(debugDir)) {
  removedCount++
}

const releaseIntermediates = [
  'build',
  'deps',
  'incremental',
  '.fingerprint',
  'examples',
  'nsis',
  'ave.pdb',
  'ave.d',
  'ave_lib.pdb',
  'ave_lib.dll',
  'ave_lib.lib',
  'libave_lib.rlib',
  '.cargo-artifact-lock',
  '.cargo-build-lock',
]

if (fs.existsSync(releaseDir)) {
  for (const name of releaseIntermediates) {
    if (removePath(path.join(releaseDir, name))) {
      removedCount++
    }
  }
}

if (version && fs.existsSync(nsisBundleDir)) {
  const expectedInstaller = `Ave_${version}_x64-setup.exe`
  for (const entry of fs.readdirSync(nsisBundleDir, { withFileTypes: true })) {
    if (
      entry.isFile() &&
      /^Ave_.*_x64-setup\.exe$/i.test(entry.name) &&
      entry.name !== expectedInstaller
    ) {
      if (removePath(path.join(nsisBundleDir, entry.name))) {
        removedCount++
      }
    }
  }
}

const remainingMb = (getDirSizeBytes(targetDir) / (1024 * 1024)).toFixed(2)
console.log(
  `[clean:target] Removed ${removedCount} intermediate/stale item(s). Remaining src-tauri/target size: ${remainingMb} MB`,
)
