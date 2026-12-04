import { invoke } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { open, save } from '@tauri-apps/plugin-dialog'
import { readFile, writeFile } from '@tauri-apps/plugin-fs'

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
}

export type OpenedDocumentFile = {
  path: string | null
  name: string
  bytes: Uint8Array
}

export type LoadedAutosaveDraft = {
  bytes: Uint8Array
  metaJson: string | null
}

function triggerBrowserDownload(bytes: Uint8Array, mime: string, fileName: string) {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  const blob = new Blob([copy], { type: mime })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = fileName
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function ensureExtension(fileName: string, ext: string): string {
  const lower = fileName.toLowerCase()
  const suffix = `.${ext.toLowerCase()}`
  return lower.endsWith(suffix) ? fileName : `${fileName}${suffix}`
}

function basename(filePath: string): string {
  const normalized = filePath.replace(/\\/g, '/')
  const parts = normalized.split('/')
  return parts[parts.length - 1] ?? filePath
}

/** Opens the native save dialog and writes PNG bytes to the chosen path. */
export async function savePng(
  bytes: Uint8Array,
  suggestedName = 'cizim.png',
): Promise<string | null> {
  const resolvedName = ensureExtension(suggestedName, 'png')
  if (!isTauriRuntime()) {
    triggerBrowserDownload(bytes, 'image/png', resolvedName)
    return null
  }

  const path = await save({
    defaultPath: resolvedName,
    filters: [{ name: 'PNG Görseli', extensions: ['png'] }],
  })

  if (!path) return null
  const finalPath = ensureExtension(path, 'png')
  await writeFile(finalPath, bytes)
  return finalPath
}

/** Opens the native save dialog and writes JPEG bytes to the chosen path. */
export async function saveJpeg(
  bytes: Uint8Array,
  suggestedName = 'cizim.jpg',
): Promise<string | null> {
  const resolvedName = /\.(jpe?g)$/i.test(suggestedName)
    ? suggestedName
    : `${suggestedName}.jpg`
  if (!isTauriRuntime()) {
    triggerBrowserDownload(bytes, 'image/jpeg', resolvedName)
    return null
  }

  const path = await save({
    defaultPath: resolvedName,
    filters: [{ name: 'JPG Görseli', extensions: ['jpg', 'jpeg'] }],
  })

  if (!path) return null
  const finalPath = /\.(jpe?g)$/i.test(path) ? path : `${path}.jpg`
  await writeFile(finalPath, bytes)
  return finalPath
}

/** Exports vector SVG markup via browser download or native Tauri save dialog. */
export async function saveSvg(
  svgText: string,
  suggestedName = 'cizim.svg',
): Promise<string | null> {
  const resolvedName = ensureExtension(suggestedName, 'svg')
  const bytes = new TextEncoder().encode(svgText)
  if (!isTauriRuntime()) {
    triggerBrowserDownload(bytes, 'image/svg+xml', resolvedName)
    return null
  }

  const path = await save({
    defaultPath: resolvedName,
    filters: [{ name: 'SVG Vektör', extensions: ['svg'] }],
  })

  if (!path) return null
  const finalPath = ensureExtension(path, 'svg')
  await writeFile(finalPath, bytes)
  return finalPath
}

/** Opens the native save dialog and writes an `.ora` OpenRaster archive. */
export async function saveOraAs(
  bytes: Uint8Array,
  suggestedName = 'cizim.ora',
): Promise<string | null> {
  const resolvedName = ensureExtension(suggestedName, 'ora')
  if (!isTauriRuntime()) {
    triggerBrowserDownload(bytes, 'application/zip', resolvedName)
    return null
  }

  const path = await save({
    defaultPath: resolvedName,
    filters: [{ name: 'OpenRaster Çizimi', extensions: ['ora'] }],
  })

  if (!path) return null
  const finalPath = ensureExtension(path, 'ora')
  await writeFile(finalPath, bytes)
  return finalPath
}

/** Writes `.ora` bytes directly to a previously opened/saved path in Tauri. */
export async function writeOraFile(path: string, bytes: Uint8Array): Promise<boolean> {
  if (!isTauriRuntime()) return false
  await writeFile(path, bytes)
  return true
}

async function openFileWithFilters(
  accept: string,
  filters: Array<{ name: string; extensions: string[] }>,
): Promise<OpenedDocumentFile | null> {
  if (!isTauriRuntime()) {
    return new Promise((resolve) => {
      const input = document.createElement('input')
      input.type = 'file'
      input.accept = accept
      let settled = false

      const finish = (value: OpenedDocumentFile | null) => {
        if (settled) return
        settled = true
        resolve(value)
      }

      input.onchange = () => {
        const file = input.files?.[0]
        if (!file) {
          finish(null)
          return
        }
        void file
          .arrayBuffer()
          .then((buf) => {
            finish({ path: null, name: file.name, bytes: new Uint8Array(buf) })
          })
          .catch(() => finish(null))
      }

      window.addEventListener(
        'focus',
        () => {
          window.setTimeout(() => {
            if (!input.files?.length) finish(null)
          }, 300)
        },
        { once: true },
      )

      input.click()
    })
  }

  const selected = await open({
    multiple: false,
    filters,
  })

  if (!selected || Array.isArray(selected)) return null
  const bytes = await readFile(selected)
  return {
    path: selected,
    name: basename(selected),
    bytes,
  }
}

/** Prompts the user to select an `.ora`, `.png`, `.jpg`, `.webp`, or `.bmp` file and returns its bytes. */
export async function openDocumentDialog(): Promise<OpenedDocumentFile | null> {
  return openFileWithFilters('.ora,.png,.jpg,.jpeg,.webp,.bmp', [
    {
      name: 'Desteklenen Dosyalar',
      extensions: ['ora', 'png', 'jpg', 'jpeg', 'webp', 'bmp'],
    },
    { name: 'OpenRaster', extensions: ['ora'] },
    { name: 'Görseller', extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp'] },
  ])
}

/** Prompts the user to pick an external image to import as a new layer. */
export async function openImageDialog(): Promise<OpenedDocumentFile | null> {
  return openFileWithFilters('.png,.jpg,.jpeg,.webp,.bmp', [
    { name: 'Görseller', extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp'] },
  ])
}

/** Writes the atomic `.ora` autosave draft + metadata to Tauri app data directory. */
export async function saveAutosaveDraft(
  bytes: Uint8Array,
  metaJson: string,
): Promise<void> {
  if (!isTauriRuntime()) return
  await invoke('save_autosave_draft_bytes', bytes)
  await invoke('save_autosave_draft_meta', { json: metaJson })
}

/** Loads any existing `.ora` autosave draft from Tauri app data directory. */
export async function loadAutosaveDraft(): Promise<LoadedAutosaveDraft | null> {
  if (!isTauriRuntime()) return null
  const buf = await invoke<ArrayBuffer>('load_autosave_draft_bytes')
  if (!buf || buf.byteLength === 0) return null
  const metaJson = await invoke<string | null>('load_autosave_draft_meta')
  return {
    bytes: new Uint8Array(buf),
    metaJson: metaJson ?? null,
  }
}

/** Clears the autosave draft once saved cleanly or discarded via New Document. */
export async function clearAutosaveDraft(): Promise<void> {
  if (!isTauriRuntime()) return
  await invoke('clear_autosave_draft')
}

/** Subscribes to Tauri window close requests so unsaved drafts flush before destroy. */
export async function onWindowCloseRequested(
  handler: () => Promise<void> | void,
): Promise<() => void> {
  if (!isTauriRuntime()) return () => {}
  let isClosing = false
  return getCurrentWindow().onCloseRequested(async (event) => {
    if (isClosing) return
    event.preventDefault()
    isClosing = true
    try {
      await handler()
    } finally {
      await getCurrentWindow().destroy()
    }
  })
}

/** Minimises the main application window. */
export async function minimizeWindow(): Promise<void> {
  if (!isTauriRuntime()) return
  await getCurrentWindow().minimize()
}

/** Toggles between maximised and restored window state. */
export async function toggleMaximizeWindow(): Promise<void> {
  if (!isTauriRuntime()) return
  await getCurrentWindow().toggleMaximize()
}

/** Closes the main application window. */
export async function closeWindow(): Promise<void> {
  if (!isTauriRuntime()) return
  await getCurrentWindow().close()
}

/** Returns whether the main window is currently maximised. */
export async function isWindowMaximized(): Promise<boolean> {
  if (!isTauriRuntime()) return false
  return getCurrentWindow().isMaximized()
}

/** Subscribes to native window resize events and returns an unsubscribe function. */
export async function onWindowResized(handler: () => void): Promise<() => void> {
  if (!isTauriRuntime()) return () => {}
  return getCurrentWindow().onResized(() => {
    handler()
  })
}

const WORKSPACE_STATE_LOCAL_KEY = 'ave_workspace_state_v1'

/** Loads persisted workspace layout JSON from Tauri's app config dir (or browser localStorage). */
export async function loadWorkspaceState(): Promise<string | null> {
  if (!isTauriRuntime()) {
    try {
      return window.localStorage.getItem(WORKSPACE_STATE_LOCAL_KEY)
    } catch {
      return null
    }
  }
  return invoke<string | null>('load_workspace_state')
}

/** Persists workspace layout JSON to Tauri's app config dir (or browser localStorage). */
export async function saveWorkspaceState(json: string): Promise<void> {
  if (!isTauriRuntime()) {
    try {
      window.localStorage.setItem(WORKSPACE_STATE_LOCAL_KEY, json)
    } catch {
      // Ignore storage quota errors in browser dev mode
    }
    return
  }
  await invoke('save_workspace_state', { json })
}

const RECENT_FILES_LOCAL_KEY = 'ave_recent_files_v1'

/** Loads persisted recent files JSON from Tauri app config dir (or browser localStorage). */
export async function loadRecentFilesJson(): Promise<string | null> {
  if (!isTauriRuntime()) {
    try {
      return window.localStorage.getItem(RECENT_FILES_LOCAL_KEY)
    } catch {
      return null
    }
  }
  return invoke<string | null>('load_recent_files')
}

/** Persists recent files JSON to Tauri app config dir (or browser localStorage). */
export async function saveRecentFilesJson(json: string): Promise<void> {
  if (!isTauriRuntime()) {
    try {
      window.localStorage.setItem(RECENT_FILES_LOCAL_KEY, json)
    } catch {
      // Ignore storage quota errors in browser dev mode
    }
    return
  }
  await invoke('save_recent_files', { json })
}

/** Reads bytes from a known recent document/image path; returns null if missing. */
export async function readFileBytesByPath(path: string): Promise<Uint8Array | null> {
  if (!isTauriRuntime()) return null
  try {
    const buf = await invoke<ArrayBuffer>('read_file_bytes', { path })
    if (!buf || buf.byteLength === 0) return null
    return new Uint8Array(buf)
  } catch {
    return null
  }
}

export type GmicEngineStatus = {
  available: boolean
  version: string
}

/** Queries whether the offline G'MIC 4.1.0 CLI filter engine is ready. */
export async function getGmicEngineStatus(): Promise<GmicEngineStatus> {
  if (isTauriRuntime()) {
    try {
      return await invoke<GmicEngineStatus>('gmic_status')
    } catch {
      return { available: false, version: '4.1.0' }
    }
  }
  try {
    const resp = await fetch('/__ave_gmic/status')
    if (!resp.ok) return { available: false, version: '4.1.0' }
    return (await resp.json()) as GmicEngineStatus
  } catch {
    return { available: false, version: '4.1.0' }
  }
}

function packGmicPayload(
  width: number,
  height: number,
  command: string,
  args: string,
  isPreview: boolean,
  pixels: Uint8ClampedArray,
): Uint8Array {
  const headerBytes = new TextEncoder().encode(
    JSON.stringify({ width, height, command, args, isPreview }),
  )
  const out = new Uint8Array(4 + headerBytes.length + pixels.byteLength)
  const view = new DataView(out.buffer)
  view.setUint32(0, headerBytes.length, true)
  out.set(headerBytes, 4)
  out.set(pixels, 4 + headerBytes.length)
  return out
}

/** Runs an external G'MIC filter on raw RGBA pixels and returns the processed RGBA buffer. */
export async function runGmicFilter(input: {
  pixels: Uint8ClampedArray
  width: number
  height: number
  command: string
  args: string
  isPreview: boolean
  signal?: AbortSignal
}): Promise<Uint8ClampedArray> {
  if (input.signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError')
  }

  const packed = packGmicPayload(
    input.width,
    input.height,
    input.command,
    input.args,
    input.isPreview,
    input.pixels,
  )

  if (isTauriRuntime()) {
    const buf = await invoke<ArrayBuffer>('run_gmic_effect', packed)
    return new Uint8ClampedArray(buf)
  }

  const bodyBytes = new Uint8Array(packed.byteLength)
  bodyBytes.set(packed)
  const resp = await fetch('/__ave_gmic/run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/octet-stream' },
    body: bodyBytes,
    signal: input.signal,
  })
  if (!resp.ok) {
    const msg = await resp.text()
    throw new Error(msg || `G'MIC hatası (${resp.status})`)
  }
  const arr = await resp.arrayBuffer()
  return new Uint8ClampedArray(arr)
}
