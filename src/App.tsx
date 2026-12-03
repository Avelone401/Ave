import { useEffect } from 'react'
import type { WorkspaceSnapshot } from '@/domain'
import { useHomeKeyboardShortcuts } from '@/hooks/useHomeKeyboardShortcuts'
import { loadWorkspaceState, saveWorkspaceState } from '@/platform/files'
import { DrawingView, HomeScreen } from '@/components'
import { useHomeStore, useWorkspaceStore } from '@/state'
import styles from '@/styles/global.module.css'

export default function App() {
  const view = useHomeStore((state) => state.view)

  useHomeKeyboardShortcuts()

  useEffect(() => {
    let hydrated = false
    let saveTimer: number | undefined

    void loadWorkspaceState()
      .then((raw) => {
        if (!raw) return
        const parsed = JSON.parse(raw) as Partial<WorkspaceSnapshot>
        useWorkspaceStore.getState().hydrateWorkspace(parsed)
      })
      .catch(() => {
        // Ignore unreadable persisted state and keep defaults.
      })
      .finally(() => {
        hydrated = true
      })

    const unsubscribe = useWorkspaceStore.subscribe((state, prevState) => {
      if (!hydrated) return
      if (state.panels === prevState.panels && state.focusMode === prevState.focusMode) {
        return
      }
      window.clearTimeout(saveTimer)
      saveTimer = window.setTimeout(() => {
        const snapshot: WorkspaceSnapshot = {
          panels: state.panels,
          focusMode: state.focusMode,
        }
        void saveWorkspaceState(JSON.stringify(snapshot)).catch(() => {
          // Non-fatal: persistence retry happens on the next layout change.
        })
      }, 300)
    })

    return () => {
      window.clearTimeout(saveTimer)
      unsubscribe()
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
