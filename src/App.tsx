import { useEffect } from 'react'
import type { WorkspaceSnapshot } from '@/domain'
import { useHomeKeyboardShortcuts } from '@/hooks/useHomeKeyboardShortcuts'
import { loadWorkspaceState, saveWorkspaceState } from '@/platform/files'
import { DrawingView, HomeScreen } from '@/components'
import { useDrawingStore, useHomeStore, useWorkspaceStore } from '@/state'
import styles from '@/styles/global.module.css'

export default function App() {
  const view = useHomeStore((state) => state.view)

  useHomeKeyboardShortcuts()

  useEffect(() => {
    let hydrated = false
    let saveTimer: number | undefined

    function schedulePersist() {
      if (!hydrated) return
      window.clearTimeout(saveTimer)
      saveTimer = window.setTimeout(() => {
        const ws = useWorkspaceStore.getState()
        const ds = useDrawingStore.getState()
        const snapshot: WorkspaceSnapshot = {
          panels: ws.panels,
          focusMode: ws.focusMode,
          currentColor: ds.currentColor,
          originalColor: ds.originalColor,
          activeBrushId: ds.activeBrushId,
        }
        void saveWorkspaceState(JSON.stringify(snapshot)).catch(() => {
          // Non-fatal: persistence retry happens on the next layout or colour change.
        })
      }, 300)
    }

    void loadWorkspaceState()
      .then((raw) => {
        if (!raw) return
        const parsed = JSON.parse(raw) as Partial<WorkspaceSnapshot>
        useWorkspaceStore.getState().hydrateWorkspace(parsed)
        useDrawingStore
          .getState()
          .hydrateColors(parsed.currentColor, parsed.originalColor)
        useDrawingStore.getState().hydrateBrushPreset(parsed.activeBrushId)
      })
      .catch(() => {
        // Ignore unreadable persisted state and keep defaults.
      })
      .finally(() => {
        hydrated = true
      })

    const unsubWorkspace = useWorkspaceStore.subscribe((state, prevState) => {
      if (state.panels === prevState.panels && state.focusMode === prevState.focusMode) {
        return
      }
      schedulePersist()
    })

    const unsubDrawing = useDrawingStore.subscribe((state, prevState) => {
      if (
        state.currentColor === prevState.currentColor &&
        state.originalColor === prevState.originalColor &&
        state.activeBrushId === prevState.activeBrushId
      ) {
        return
      }
      schedulePersist()
    })

    return () => {
      window.clearTimeout(saveTimer)
      unsubWorkspace()
      unsubDrawing()
    }
  }, [])

  return (
    <div className={styles.root}>
      <div className={styles.content}>
        {view === 'home' && <HomeScreen />}
        {view === 'drawing' && <DrawingView />}
      </div>
    </div>
  )
}
