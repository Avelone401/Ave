import { useEffect } from 'react'
import {
  DEFAULT_DOCUMENT_NAME,
  type RecentFile,
  type WorkspaceSnapshot,
} from '@/domain'
import { decodeOraBytes } from '@/canvas'
import { useGlobalSliderWheel } from '@/hooks/useGlobalSliderWheel'
import { useHomeKeyboardShortcuts } from '@/hooks/useHomeKeyboardShortcuts'
import {
  loadAutosaveDraft,
  loadRecentFilesJson,
  loadWorkspaceState,
  saveRecentFilesJson,
  saveWorkspaceState,
} from '@/platform/files'
import { DrawingView, HomeScreen, NewDocumentDialog } from '@/components'
import { useDrawingStore, useHomeStore, useWorkspaceStore } from '@/state'
import styles from '@/styles/global.module.css'

export default function App() {
  const view = useHomeStore((state) => state.view)

  useHomeKeyboardShortcuts()
  useGlobalSliderWheel()

  useEffect(() => {
    let hydrated = false
    let saveTimer: number | undefined

    function buildSnapshotJson(): string {
      const ws = useWorkspaceStore.getState()
      const ds = useDrawingStore.getState()
      const hs = useHomeStore.getState()
      const snapshot: WorkspaceSnapshot = {
        panels: ws.panels,
        focusMode: ws.focusMode,
        currentColor: ds.currentColor,
        originalColor: ds.originalColor,
        recentColors: ds.recentColors,
        activeBrushId: ds.activeBrushId,
        lastNewDocument: hs.lastNewDocument ?? undefined,
        favoriteEffectIds: ws.favoriteEffectIds,
        recentEffectIds: ws.recentEffectIds,
        effectsStudioLayout: ws.effectsStudioLayout,
      }
      return JSON.stringify(snapshot)
    }

    function flushPersist() {
      if (!hydrated) return
      window.clearTimeout(saveTimer)
      saveTimer = undefined
      void saveWorkspaceState(buildSnapshotJson()).catch(() => {
        // Non-fatal: persistence retry happens on the next layout or colour change.
      })
    }

    function schedulePersist() {
      if (!hydrated) return
      window.clearTimeout(saveTimer)
      saveTimer = window.setTimeout(flushPersist, 300)
    }

    function handlePageHide() {
      if (saveTimer !== undefined) {
        flushPersist()
      }
    }
    window.addEventListener('pagehide', handlePageHide)

    const loadRecents = loadRecentFilesJson()
      .then((raw) => {
        if (!raw) {
          useHomeStore.getState().setRecentFiles([])
          return
        }
        const parsed = JSON.parse(raw)
        if (Array.isArray(parsed)) {
          const valid = parsed.filter(
            (item): item is RecentFile =>
              Boolean(item) &&
              typeof item.id === 'string' &&
              typeof item.path === 'string' &&
              typeof item.filename === 'string' &&
              typeof item.width === 'number' &&
              typeof item.height === 'number',
          )
          useHomeStore.getState().setRecentFiles(valid)
        } else {
          useHomeStore.getState().setRecentFiles([])
        }
      })
      .catch(() => {
        useHomeStore.getState().setRecentFiles([])
      })

    const recoverDraft = loadAutosaveDraft()
      .then(async (draft) => {
        if (!draft) return
        const parsed = await decodeOraBytes(draft.bytes)
        let documentName = DEFAULT_DOCUMENT_NAME
        if (draft.metaJson) {
          try {
            const meta = JSON.parse(draft.metaJson) as { documentName?: string }
            if (typeof meta.documentName === 'string' && meta.documentName.trim()) {
              documentName = meta.documentName.trim()
            }
          } catch {
            // Ignore corrupt draft metadata JSON and fall back to default name.
          }
        }
        useDrawingStore.getState().loadDocument({
          width: parsed.width,
          height: parsed.height,
          dpi: parsed.dpi,
          layers: parsed.layers.map((item) => item.layer),
          activeLayerId: parsed.activeLayerId,
          activeBrushId: parsed.activeBrushId,
          filePath: null,
          documentName,
          layerBitmaps: parsed.layers.map((item) => ({
            layerId: item.layer.id,
            pngBytes: item.pngBytes,
            offsetX: item.offsetX,
            offsetY: item.offsetY,
          })),
          isDirty: true,
        })
        useHomeStore.getState().openRecoveredDocument()
      })
      .catch(() => {
        // Ignore unreadable recovery draft.
      })

    void Promise.allSettled([
      loadWorkspaceState()
        .then((raw) => {
          if (!raw) return
          const parsed = JSON.parse(raw) as Partial<WorkspaceSnapshot>
          useWorkspaceStore.getState().hydrateWorkspace(parsed)
          useDrawingStore
            .getState()
            .hydrateColors(parsed.currentColor, parsed.originalColor, parsed.recentColors)
          useDrawingStore.getState().hydrateBrushPreset(parsed.activeBrushId)
          if (parsed.lastNewDocument) {
            useHomeStore.getState().setLastNewDocument(parsed.lastNewDocument)
          }
        })
        .catch(() => {
          // Ignore unreadable persisted state and keep defaults.
        }),
      loadRecents,
      recoverDraft,
    ]).finally(() => {
      hydrated = true
    })

    const unsubWorkspace = useWorkspaceStore.subscribe((state, prevState) => {
      if (
        state.panels === prevState.panels &&
        state.focusMode === prevState.focusMode &&
        state.favoriteEffectIds === prevState.favoriteEffectIds &&
        state.recentEffectIds === prevState.recentEffectIds &&
        state.effectsStudioLayout === prevState.effectsStudioLayout
      ) {
        return
      }
      schedulePersist()
    })

    const unsubDrawing = useDrawingStore.subscribe((state, prevState) => {
      if (
        state.currentColor === prevState.currentColor &&
        state.originalColor === prevState.originalColor &&
        state.recentColors === prevState.recentColors &&
        state.activeBrushId === prevState.activeBrushId
      ) {
        return
      }
      schedulePersist()
    })

    const unsubHome = useHomeStore.subscribe((state, prevState) => {
      if (state.lastNewDocument !== prevState.lastNewDocument) {
        schedulePersist()
      }
      if (
        state.recentFilesHydrated &&
        state.recentFiles !== prevState.recentFiles
      ) {
        void saveRecentFilesJson(JSON.stringify(state.recentFiles)).catch(() => {
          // Non-fatal recent files persistence error
        })
      }
    })

    return () => {
      window.removeEventListener('pagehide', handlePageHide)
      window.clearTimeout(saveTimer)
      unsubWorkspace()
      unsubDrawing()
      unsubHome()
    }
  }, [])

  return (
    <div className={styles.root}>
      <div className={styles.content}>
        {view === 'home' && <HomeScreen />}
        {view === 'drawing' && <DrawingView />}
      </div>
      <NewDocumentDialog />
    </div>
  )
}
