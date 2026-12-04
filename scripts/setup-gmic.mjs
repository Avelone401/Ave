import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT_DIR = path.resolve(__dirname, '..')
const GMIC_DIR = path.join(ROOT_DIR, 'src-tauri', 'resources', 'gmic')
const CATALOG_OUT = path.join(ROOT_DIR, 'src', 'domain', 'gmicCatalog.json')

const GMIC_ZIP_URL = 'https://gmic.eu/get_file.php?file=windows/gmic_4.1.0_cli_win64.zip'
const GMIC_UPDATE_URL = 'https://gmic.eu/update410.gmic'

const CATEGORY_TR = {
  'Arrays & Tiles': 'Diziler & Döşeme',
  Artistic: 'Sanatsal',
  'Black & White': 'Siyah & Beyaz',
  Colors: 'Renkler',
  Contours: 'Konturlar',
  Deformations: 'Deformasyonlar',
  Degradations: 'Bozulmalar',
  Details: 'Detaylar',
  'Film Emulation': 'Film Öykünme',
  Frames: 'Çerçeveler',
  Frequencies: 'Frekanslar',
  Layers: 'Katmanlar',
  'Lights & Shadows': 'Işık & Gölge',
  Patterns: 'Desenler',
  Rendering: 'Oluşturma',
  Repair: 'Onarım',
  Various: 'Diğer',
}

const EXCLUDED_TOP_CATEGORIES = new Set([
  'About',
  'Testing',
  'Sequences',
  'Stereoscopic 3D',
  'Layers',
  'Map Projection',
  'Silhouettes',
])

const EXCLUDED_NAME_RE =
  /\b(interactive|3d|stereoscopic|anaglyph|video|animation|sequence|import|export|custom code|g'mic-qt|download|about|privacy|release notes|send feedback|what's new|tribute)\b/i

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true })
}

function downloadFile(url, destPath) {
  console.log(`Downloading ${url} -> ${destPath}`)
  execFileSync(
    'curl.exe',
    ['-fsSL', '-A', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', '-o', destPath, url],
    { stdio: 'inherit' },
  )
}

function findFilesRecursive(dir) {
  const results = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      results.push(...findFilesRecursive(full))
    } else {
      results.push(full)
    }
  }
  return results
}

function ensureGmicBinaries() {
  ensureDir(GMIC_DIR)
  const exePath = path.join(GMIC_DIR, 'gmic.exe')
  const updatePath = path.join(GMIC_DIR, 'update410.gmic')

  if (!fs.existsSync(exePath)) {
    const zipPath = path.join(GMIC_DIR, 'gmic_4.1.0_cli_win64.zip')
    const extractDir = path.join(GMIC_DIR, '_extract')
    downloadFile(GMIC_ZIP_URL, zipPath)

    if (fs.existsSync(extractDir)) {
      fs.rmSync(extractDir, { recursive: true, force: true })
    }
    ensureDir(extractDir)

    execFileSync('tar.exe', ['-xf', zipPath, '-C', extractDir], { stdio: 'inherit' })

    const extractedFiles = findFilesRecursive(extractDir)
    let copiedBinaryCount = 0
    for (const file of extractedFiles) {
      const base = path.basename(file)
      const lower = base.toLowerCase()
      if (lower === 'gmic.exe' || lower.endsWith('.dll') || lower === 'copying' || lower === 'license') {
        const dest = path.join(GMIC_DIR, base)
        fs.copyFileSync(file, dest)
        if (lower === 'gmic.exe' || lower.endsWith('.dll')) {
          copiedBinaryCount++
        }
      }
    }

    fs.rmSync(extractDir, { recursive: true, force: true })
    fs.rmSync(zipPath, { force: true })
    console.log(`Extracted ${copiedBinaryCount} G'MIC binary files into ${GMIC_DIR}`)
  } else {
    console.log(`Found existing gmic.exe at ${exePath}`)
  }

  if (!fs.existsSync(updatePath)) {
    downloadFile(GMIC_UPDATE_URL, updatePath)
  } else {
    console.log(`Found existing update410.gmic at ${updatePath}`)
  }

  return { exePath, updatePath }
}

function readUpdateFileText(updatePath) {
  const buf = fs.readFileSync(updatePath)
  const head = buf.subarray(0, 64).toString('utf8')
  if (head.startsWith('1 uint8 little_endian')) {
    const nl1 = buf.indexOf(10)
    const nl2 = buf.indexOf(10, nl1 + 1)
    if (nl2 !== -1) {
      return zlib.inflateSync(buf.subarray(nl2 + 1)).toString('utf8')
    }
  }
  return buf.toString('utf8')
}

function stripHtmlTags(text) {
  return text.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').trim()
}

function splitTopLevelArgs(argStr) {
  const args = []
  let current = ''
  let inQuote = false
  let parenDepth = 0

  for (let i = 0; i < argStr.length; i++) {
    const ch = argStr[i]
    if (ch === '"' && argStr[i - 1] !== '\\') {
      inQuote = !inQuote
      current += ch
    } else if (!inQuote && ch === '(') {
      parenDepth++
      current += ch
    } else if (!inQuote && ch === ')') {
      parenDepth = Math.max(0, parenDepth - 1)
      current += ch
    } else if (!inQuote && parenDepth === 0 && ch === ',') {
      args.push(current.trim())
      current = ''
    } else {
      current += ch
    }
  }
  if (current.trim().length > 0 || argStr.trim().endsWith(',')) {
    args.push(current.trim())
  }
  return args
}

function unquote(val) {
  const s = val.trim()
  if (s.length >= 2 && s.startsWith('"') && s.endsWith('"')) {
    return s.slice(1, -1).replace(/\\"/g, '"')
  }
  return s
}

function toHexColor(r, g, b) {
  const clampByte = (n) => Math.max(0, Math.min(255, Math.round(Number(n) || 0)))
  return (
    '#' +
    [clampByte(r), clampByte(g), clampByte(b)]
      .map((n) => n.toString(16).padStart(2, '0'))
      .join('')
  )
}

function parseParamLine(rawParam, index) {
  const trimmed = rawParam.trim()
  if (/^[~_]?separator\s*\(/i.test(trimmed)) {
    return { ok: true, ignore: false, param: { id: `sep_${index}`, label: '', kind: 'separator' } }
  }

  const eqIdx = trimmed.indexOf('=')
  if (eqIdx === -1) {
    return { ok: true, ignore: true }
  }

  const label = stripHtmlTags(trimmed.slice(0, eqIdx))
  let widgetExpr = trimmed.slice(eqIdx + 1).trim()
  if (widgetExpr.startsWith('~') || widgetExpr.startsWith('_')) {
    widgetExpr = widgetExpr.slice(1).trim()
  }

  // Strip visibility / dynamic suffix e.g. int(0,0,10)_2 or point(...)_0
  widgetExpr = widgetExpr.replace(/\)\s*_[0-2]$/, ')')

  const match = /^([a-zA-Z0-9_]+)\s*\((.*)\)\s*$/.exec(widgetExpr)
  if (!match) {
    return { ok: false, reason: `Unparsed widget: ${widgetExpr}` }
  }

  const widget = match[1].toLowerCase()
  const rawArgs = splitTopLevelArgs(match[2])

  if (widget === 'note' || widget === 'link') {
    return { ok: true, ignore: true }
  }
  if (widget === 'separator') {
    return { ok: true, ignore: false, param: { id: `sep_${index}`, label, kind: 'separator' } }
  }
  if (widget === 'file' || widget === 'folder' || widget === 'button') {
    return { ok: false, reason: `Unsupported widget: ${widget}` }
  }

  const id = `p${index}`

  if (widget === 'int' || widget === 'float') {
    const def = Number(rawArgs[0])
    const min = rawArgs[1] !== undefined ? Number(rawArgs[1]) : 0
    const max = rawArgs[2] !== undefined ? Number(rawArgs[2]) : Math.max(100, def || 100)
    if (!Number.isFinite(def) || !Number.isFinite(min) || !Number.isFinite(max) || min >= max) {
      return { ok: false, reason: `Invalid numeric range for ${widget}` }
    }
    const clampedDef = Math.max(min, Math.min(max, def))
    const step =
      widget === 'int'
        ? 1
        : Number(((max - min) <= 2 ? 0.01 : (max - min) <= 20 ? 0.05 : 0.1).toFixed(2))
    return {
      ok: true,
      ignore: false,
      param: {
        id,
        label,
        kind: widget,
        default: widget === 'int' ? Math.round(clampedDef) : clampedDef,
        min,
        max,
        step,
      },
    }
  }

  if (widget === 'bool') {
    const num = Number(rawArgs[0])
    return {
      ok: true,
      ignore: false,
      param: {
        id,
        label,
        kind: 'bool',
        default: Boolean(num === 1 || rawArgs[0]?.toLowerCase() === 'true'),
      },
    }
  }

  if (widget === 'choice') {
    const firstIsNum = rawArgs.length > 1 && /^\d+$/.test(rawArgs[0])
    const defaultIndex = firstIsNum ? Number(rawArgs[0]) : 0
    const options = (firstIsNum ? rawArgs.slice(1) : rawArgs).map(unquote).filter(Boolean)
    if (options.length === 0) {
      return { ok: false, reason: 'Empty choice options' }
    }
    return {
      ok: true,
      ignore: false,
      param: {
        id,
        label,
        kind: 'choice',
        default: Math.max(0, Math.min(options.length - 1, defaultIndex)),
        options,
      },
    }
  }

  if (widget === 'color') {
    const hasAlpha = rawArgs.length >= 4 && rawArgs[3] !== ''
    return {
      ok: true,
      ignore: false,
      param: {
        id,
        label,
        kind: 'color',
        default: toHexColor(rawArgs[0], rawArgs[1], rawArgs[2]),
        alpha: hasAlpha ? Math.max(0, Math.min(255, Math.round(Number(rawArgs[3]) || 255))) : undefined,
      },
    }
  }

  if (widget === 'point') {
    const x = Number(rawArgs[0])
    const y = Number(rawArgs[1])
    return {
      ok: true,
      ignore: false,
      param: {
        id,
        label,
        kind: 'point',
        defaultX: Number.isFinite(x) ? Math.max(0, Math.min(100, x)) : 50,
        defaultY: Number.isFinite(y) ? Math.max(0, Math.min(100, y)) : 50,
      },
    }
  }

  if (widget === 'text') {
    const textVal = rawArgs.length >= 2 && /^[01]$/.test(rawArgs[0]) ? unquote(rawArgs[1]) : unquote(rawArgs[0] ?? '')
    return {
      ok: true,
      ignore: false,
      param: {
        id,
        label,
        kind: 'text',
        default: textVal,
      },
    }
  }

  return { ok: false, reason: `Unknown widget ${widget}` }
}

function buildCatalogFromUpdateFile(updatePath) {
  const raw = readUpdateFileText(updatePath)
  const lines = raw.split(/\r?\n/)

  const categoryStack = []
  let currentFilter = null
  const parsedFilters = []

  const flushCurrent = () => {
    if (!currentFilter) return
    const f = currentFilter
    currentFilter = null

    if (f.invalid) return
    if (EXCLUDED_TOP_CATEGORIES.has(f.topCategoryEn)) return
    if (EXCLUDED_NAME_RE.test(f.name)) return

    while (f.params.length > 0 && f.params[0].kind === 'separator') f.params.shift()
    while (f.params.length > 0 && f.params[f.params.length - 1].kind === 'separator') f.params.pop()

    // Skip giant overly complex GUI forms (> 16 editable params) to keep catalog crisp & UI clean
    const editableCount = f.params.filter((p) => p.kind !== 'separator').length
    if (editableCount > 16) return

    const categoryTr = CATEGORY_TR[f.topCategoryEn] ?? 'Diğer'
    parsedFilters.push({
      id: `gmic:${f.command}`,
      name: f.name,
      categoryId: categoryTr,
      command: f.command,
      params: f.params,
    })
  }

  for (const line of lines) {
    if (!line.startsWith('#@gui')) {
      if (currentFilter && !line.startsWith('#')) {
        flushCurrent()
      }
      continue
    }

    if (line.startsWith('#@gui :')) {
      if (!currentFilter || currentFilter.invalid) continue
      const body = line.slice('#@gui :'.length).trim()
      if (!body) continue
      const parsed = parseParamLine(body, currentFilter.params.length)
      if (!parsed.ok) {
        currentFilter.invalid = true
        continue
      }
      if (!parsed.ignore && parsed.param) {
        currentFilter.params.push(parsed.param)
      }
      continue
    }

    const content = line.slice('#@gui'.length).trim()
    if (!content) continue

    const colonIdx = content.indexOf(':')
    if (colonIdx === -1) {
      flushCurrent()
      const headerMatch = /^(_*)(.*)$/.exec(content)
      if (headerMatch) {
        const ups = headerMatch[1].length
        for (let i = 0; i < ups; i++) {
          categoryStack.pop()
        }
        const cleaned = stripHtmlTags(headerMatch[2])
        if (cleaned) {
          categoryStack.push(cleaned)
        }
      }
      continue
    }

    // Filter header: "#@gui Name:command,preview(type)"
    flushCurrent()
    const rawName = stripHtmlTags(content.slice(0, colonIdx))
    const rest = content.slice(colonIdx + 1).trim()
    // Skip multi-layer input/output specifiers like ": *"
    if (rest.includes(':')) continue

    const firstCmd = rest.split(',')[0].trim()
    const cleanCmd = /^[a-zA-Z0-9_]+$/.test(firstCmd) ? firstCmd : null
    if (!cleanCmd || cleanCmd === '_none_' || !rawName || rawName.startsWith('[')) {
      continue
    }

    currentFilter = {
      name: rawName,
      topCategoryEn: categoryStack[0] ?? 'Various',
      command: cleanCmd,
      params: [],
      invalid: false,
    }
  }
  flushCurrent()

  const seenCommands = new Set()
  const uniqueFilters = []
  for (const f of parsedFilters) {
    if (seenCommands.has(f.command)) continue
    seenCommands.add(f.command)
    uniqueFilters.push(f)
  }

  return uniqueFilters
}

const { exePath, updatePath } = ensureGmicBinaries()
const filters = buildCatalogFromUpdateFile(updatePath)
fs.writeFileSync(CATALOG_OUT, JSON.stringify({ version: '4.1.0', filters }), 'utf8')
const sizeKb = (fs.statSync(CATALOG_OUT).size / 1024).toFixed(1)
const byCategory = {}
for (const f of filters) {
  byCategory[f.categoryId] = (byCategory[f.categoryId] ?? 0) + 1
}
console.log(`Generated ${CATALOG_OUT} (${sizeKb} KB, ${filters.length} filters)`)
console.log('Categories:', byCategory)
console.log(`Binary ready: ${exePath}`)
