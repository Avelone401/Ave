import { useEffect, useRef, type RefObject } from 'react'
import type { CanvasSurfaceHandle } from '@/canvas'
import {
  clearAutosaveDraft,
  isTauriRuntime,
  onWindowCloseRequested,
  saveAutosaveDraft,
  writeOraFile,
} from '@/platform/files'
import { useDrawingStore } from '@/state'

const AUTOSAVE_DELAY_MS = 3000

/**
 * Persists changes automatically ~3 s after editing stops and flushes on window close (PRD §12.2, D-104).
 */
export function useAutosave(canvasRef: RefObject<CanvasSurfaceHandle | null>) {
  const lastSavedRevisionRef = useRef(useDrawingStore.getState().contentRevision)
  const activeSavePromiseRef = useRef<Promise<void> | null>(null)
  const timerRef = useRef<number | undefined>(undefined)

  useEffect(() => {
    async function performAutosave(): Promise<void> {
      if (activeSavePromiseRef.current) {
        await activeSavePromiseRef.current
      }

      const canvas = canvasRef.current
      if (!canvas) return

      const state = useDrawingStore.getState()
      if (!state.isDirty && state.contentRevision === lastSavedRevisionRef.current) {
        return
      }

      const revisionAtStart = state.contentRevision
      const targetPath = state.filePath

      const task = (async () => {
        state.setAutosaveStatus('saving')
        try {
          const bytes = await canvas.serializeOra()

          if (targetPath && targetPath.toLowerCase().endsWith('.ora')) {
            const wrote = await writeOraFile(targetPath, bytes)
            if (wrote) {
              useDrawingStore.getState().markDocumentSaved(targetPath)
              lastSavedRevisionRef.current = revisionAtStart
              await clearAutosaveDraft().catch(() => {})
              return
            }
          }

          if (isTauriRuntime()) {
            const latest = useDrawingStore.getState()
            const metaJson = JSON.stringify({
              documentName: latest.documentName,
              width: latest.documentWidth,
              height: latest.documentHeight,
              dpi: latest.documentDpi,
              savedAt: Date.now(),
            })
            await saveAutosaveDraft(bytes, metaJson)
          }

          useDrawingStore.getState().setAutosaveStatus('saved', Date.now())
          lastSavedRevisionRef.current = revisionAtStart
        } catch {
          useDrawingStore.getState().setAutosaveStatus('error')
        }
      })()

      activeSavePromiseRef.current = task.finally(() => {
        if (activeSavePromiseRef.current === task) {
          activeSavePromiseRef.current = null
        }
      })
      await activeSavePromiseRef.current
    }

    function scheduleAutosave() {
      window.clearTimeout(timerRef.current)
      timerRef.current = window.setTimeout(() => {
        const canvas = canvasRef.current
        if (canvas?.hasPendingTransform()) {
          scheduleAutosave()
          return
        }
        void performAutosave()
      }, AUTOSAVE_DELAY_MS)
    }

    const unsubStore = useDrawingStore.subscribe((state, prevState) => {
      if (state.resetToken !== prevState.resetToken) {
        window.clearTimeout(timerRef.current)
        lastSavedRevisionRef.current = state.contentRevision
        return
      }

      if (state.lastSavedAt !== prevState.lastSavedAt && !state.isDirty) {
        window.clearTimeout(timerRef.current)
        lastSavedRevisionRef.current = state.contentRevision
        return
      }

      if (state.contentRevision !== prevState.contentRevision && state.isDirty) {
        scheduleAutosave()
      }
    })

    let active = true
    let unlistenClose: (() => void) | undefined
    void onWindowCloseRequested(async () => {
      window.clearTimeout(timerRef.current)
      const state = useDrawingStore.getState()
      const hasUnsavedWork =
        state.contentRevision !== lastSavedRevisionRef.current || state.isDirty
      if (!hasUnsavedWork) {
        await activeSavePromiseRef.current
        return
      }
      canvasRef.current?.applySelectionTransform()
      await performAutosave()
    }).then((unlisten) => {
      if (active) {
        unlistenClose = unlisten
      } else {
        unlisten()
      }
    })

    return () => {
      active = false
      window.clearTimeout(timerRef.current)
      unsubStore()
      unlistenClose?.()
    }
  }, [canvasRef])
}
