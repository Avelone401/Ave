import { invoke } from '@tauri-apps/api/core'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { save } from '@tauri-apps/plugin-dialog'
import { writeFile } from '@tauri-apps/plugin-fs'

function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window
}

/** Opens the native save dialog and writes PNG bytes to the chosen path. */
export async function savePng(
  bytes: Uint8Array,
  suggestedName = 'cizim.png',
): Promise<string | null> {
  if (!isTauriRuntime()) return null

  const path = await save({
    defaultPath: suggestedName,
    filters: [{ name: 'PNG Görseli', extensions: ['png'] }],
  })

  if (!path) return null

  await writeFile(path, bytes)
  return path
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

/** Loads persisted workspace layout JSON from Tauri's app config directory. */
export async function loadWorkspaceState(): Promise<string | null> {
  if (!isTauriRuntime()) return null
  return invoke<string | null>('load_workspace_state')
}

/** Persists workspace layout JSON to Tauri's app config directory. */
export async function saveWorkspaceState(json: string): Promise<void> {
  if (!isTauriRuntime()) return
  await invoke('save_workspace_state', { json })
}
