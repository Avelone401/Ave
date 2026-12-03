import { useEffect, useState } from 'react'
import {
  closeWindow,
  isWindowMaximized,
  minimizeWindow,
  onWindowResized,
  toggleMaximizeWindow,
} from '@/platform/files'
import { useDrawingStore, useWorkspaceStore } from '@/state'
import { InfoDialog, type InfoDialogKind } from './InfoDialog'
import { MenuBar, type DrawingMenuActions } from './MenuBar'
import styles from './TitleBar.module.css'

type TitleBarProps = {
  menuActions?: DrawingMenuActions
}

/** Custom frameless window title bar with integrated menu bar and window controls. */
export function TitleBar({ menuActions }: TitleBarProps) {
  const scale = useDrawingStore((state) => state.view.scale)
  const documentName = useDrawingStore((state) => state.documentName)
  const isDirty = useDrawingStore((state) => state.isDirty)
  const setFocusMode = useWorkspaceStore((state) => state.setFocusMode)
  const [isMaximized, setIsMaximized] = useState(false)
  const [activeDialog, setActiveDialog] = useState<InfoDialogKind | null>(null)

  useEffect(() => {
    let active = true
    let unlisten: (() => void) | undefined

    async function syncMaximizedState() {
      const maximised = await isWindowMaximized()
      if (active) setIsMaximized(maximised)
    }

    void syncMaximizedState()
    void onWindowResized(() => {
      void syncMaximizedState()
    }).then((fn) => {
      if (active) {
        unlisten = fn
      } else {
        fn()
      }
    })

    return () => {
      active = false
      unlisten?.()
    }
  }, [])

  return (
    <>
      <header className={styles.titleBar}>
        <div className={styles.leading}>
          <div className={styles.brand} data-tauri-drag-region>
            <svg
              className={styles.mark}
              width="14"
              height="14"
              viewBox="0 0 16 16"
              fill="none"
              aria-hidden="true"
              data-tauri-drag-region
            >
              <path
                d="M3.5 13L8 3L12.5 13M5.2 9.5H10.8"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            {!menuActions && (
              <span className={styles.appName} data-tauri-drag-region>
                Ave
              </span>
            )}
          </div>

          {menuActions && <MenuBar actions={menuActions} onOpenDialog={setActiveDialog} />}
          <div className={styles.dragFill} data-tauri-drag-region />
        </div>

        <div className={styles.documentTitle} data-tauri-drag-region>
          {menuActions ? `${documentName}${isDirty ? ' •' : ''}` : ''}
        </div>

        <div className={styles.trailing}>
          <div className={styles.dragFill} data-tauri-drag-region />

          {menuActions && (
            <div className={styles.statusActions}>
              <button
                type="button"
                className={styles.statusButton}
                onClick={menuActions.onResetZoom}
                aria-label="Gerçek Boyut (%100)"
                title="Gerçek Boyut (%100) — Ctrl+0"
              >
                %{Math.round(scale * 100)}
              </button>

              <button
                type="button"
                className={styles.statusButton}
                onClick={() => setFocusMode(true)}
                aria-label="Odak Modu"
                title="Odak Modu (Tab)"
              >
                <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path
                    d="M4 10L8 6L12 10"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </button>

              <span className={styles.trailingDivider} aria-hidden="true" />
            </div>
          )}

          <div className={styles.controls}>
            <button
              type="button"
              className={styles.controlButton}
              onClick={() => void minimizeWindow()}
              aria-label="Küçült"
              title="Küçült"
            >
              <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
                <path d="M1.5 5H8.5" stroke="currentColor" strokeWidth="1.1" />
              </svg>
            </button>

            <button
              type="button"
              className={styles.controlButton}
              onClick={() => void toggleMaximizeWindow()}
              aria-label={isMaximized ? 'Önceki Boyut' : 'Ekranı Kapla'}
              title={isMaximized ? 'Önceki Boyut' : 'Ekranı Kapla'}
            >
              {isMaximized ? (
                <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
                  <path
                    d="M3.2 2H8V6.8M2 3.2H6.8V8H2V3.2Z"
                    stroke="currentColor"
                    strokeWidth="1.1"
                  />
                </svg>
              ) : (
                <svg width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
                  <rect
                    x="1.75"
                    y="1.75"
                    width="6.5"
                    height="6.5"
                    stroke="currentColor"
                    strokeWidth="1.1"
                  />
                </svg>
              )}
            </button>

            <button
              type="button"
              className={`${styles.controlButton} ${styles.closeButton}`}
              onClick={() => void closeWindow()}
              aria-label="Kapat"
              title="Kapat"
            >
              <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
                <path
                  d="M2 2L8 8M8 2L2 8"
                  stroke="currentColor"
                  strokeWidth="1.1"
                  strokeLinecap="round"
                />
              </svg>
            </button>
          </div>
        </div>
      </header>

      <InfoDialog kind={activeDialog} onClose={() => setActiveDialog(null)} />
    </>
  )
}
