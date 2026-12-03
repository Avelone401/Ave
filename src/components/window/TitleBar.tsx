import { useEffect, useState } from 'react'
import {
  closeWindow,
  isWindowMaximized,
  minimizeWindow,
  onWindowResized,
  toggleMaximizeWindow,
} from '@/platform/files'
import { useHomeStore } from '@/state'
import styles from './TitleBar.module.css'

/** Custom frameless window title bar with drag region and window controls. */
export function TitleBar() {
  const view = useHomeStore((state) => state.view)
  const [isMaximized, setIsMaximized] = useState(false)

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

  const documentTitle = view === 'drawing' ? 'Adsız Çizim' : ''

  return (
    <header className={styles.titleBar}>
      <div className={styles.leading} data-tauri-drag-region>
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
        <span className={styles.appName} data-tauri-drag-region>
          Ave
        </span>
      </div>

      <div className={styles.documentTitle} data-tauri-drag-region>
        {documentTitle}
      </div>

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
    </header>
  )
}
