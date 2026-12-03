import { useEffect, useRef, type RefObject } from 'react'
import { MAX_BRUSH_SIZE, MIN_BRUSH_SIZE } from '@/domain'
import { useDrawingStore, useWorkspaceStore } from '@/state'
import { FloatingPanel } from './FloatingPanel'
import styles from './ToolPanel.module.css'

type ToolPanelProps = {
  containerRef: RefObject<HTMLDivElement | null>
}

function BrushIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M11.8 2.2L13.8 4.2L6.2 11.8L3.4 12.6L4.2 9.8L11.8 2.2Z"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function EraserIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M6.5 3.5L12.5 9.5L8.8 13.2H4.2L2.5 11.5L6.5 3.5Z"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <path d="M5.2 6.8L9.7 11.3" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  )
}

function LassoIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M4.2 4.5C6.5 2.4 11.2 2.8 12.6 5.8C13.9 8.5 11.3 11.8 7.6 11.8C4.4 11.8 2.4 9.5 3.1 6.7"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeDasharray="2.2 1.8"
        strokeLinecap="round"
      />
      <circle cx="5.2" cy="12.2" r="1.3" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  )
}

/** Left floating tool panel with brush/eraser/selection tools and size slider. */
export function ToolPanel({ containerRef }: ToolPanelProps) {
  const tool = useDrawingStore((state) => state.tool)
  const setTool = useDrawingStore((state) => state.setTool)
  const activeSize = useDrawingStore((state) =>
    state.tool === 'brush' ? state.brushConfig.size : state.eraserConfig.size,
  )
  const setToolSize = useDrawingStore((state) => state.setToolSize)
  const setSizePreviewVisible = useDrawingStore((state) => state.setSizePreviewVisible)
  const flashSizePreview = useDrawingStore((state) => state.flashSizePreview)

  const isDraggingSliderRef = useRef(false)
  const cleanupDragRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    return () => {
      cleanupDragRef.current?.()
    }
  }, [])

  function handleSizeSliderPointerDown() {
    cleanupDragRef.current?.()
    isDraggingSliderRef.current = true
    setSizePreviewVisible(true)

    function endDrag() {
      isDraggingSliderRef.current = false
      setSizePreviewVisible(false)
      window.removeEventListener('pointerup', endDrag)
      window.removeEventListener('pointercancel', endDrag)
      cleanupDragRef.current = null
    }

    window.addEventListener('pointerup', endDrag, { once: true })
    window.addEventListener('pointercancel', endDrag, { once: true })
    cleanupDragRef.current = () => {
      isDraggingSliderRef.current = false
      window.removeEventListener('pointerup', endDrag)
      window.removeEventListener('pointercancel', endDrag)
    }
  }

  function openBrushPanel(event: React.MouseEvent) {
    event.preventDefault()
    useWorkspaceStore.getState().setPanelMode('brushes', 'normal')
  }

  const compactTools = (
    <div className={styles.compactStack}>
      <button
        type="button"
        className={`${styles.iconButton} ${tool === 'brush' ? styles.selected : ''}`}
        onClick={() => setTool('brush')}
        onContextMenu={openBrushPanel}
        aria-label="Fırça (B)"
        title="Fırça (B) · Sağ tık: Ayarlar"
      >
        <BrushIcon />
      </button>
      <button
        type="button"
        className={`${styles.iconButton} ${tool === 'eraser' ? styles.selected : ''}`}
        onClick={() => setTool('eraser')}
        onContextMenu={openBrushPanel}
        aria-label="Silgi (E)"
        title="Silgi (E) · Sağ tık: Ayarlar"
      >
        <EraserIcon />
      </button>
      <button
        type="button"
        className={`${styles.iconButton} ${tool === 'select' ? styles.selected : ''}`}
        onClick={() => setTool('select')}
        aria-label="Serbest Seçim (S)"
        title="Serbest Seçim (S)"
      >
        <LassoIcon />
      </button>
    </div>
  )

  return (
    <FloatingPanel
      id="tools"
      title="Araçlar"
      containerRef={containerRef}
      defaultAnchor="top-left"
      smallContent={compactTools}
    >
      <div className={styles.normalStack}>
        <button
          type="button"
          className={`${styles.toolButton} ${tool === 'brush' ? styles.selected : ''}`}
          onClick={() => setTool('brush')}
          onContextMenu={openBrushPanel}
          title="Fırça (B) · Sağ tık: Ayarlar"
        >
          <BrushIcon />
          <span>Fırça</span>
        </button>

        <button
          type="button"
          className={`${styles.toolButton} ${tool === 'eraser' ? styles.selected : ''}`}
          onClick={() => setTool('eraser')}
          onContextMenu={openBrushPanel}
          title="Silgi (E) · Sağ tık: Ayarlar"
        >
          <EraserIcon />
          <span>Silgi</span>
        </button>

        <button
          type="button"
          className={`${styles.toolButton} ${tool === 'select' ? styles.selected : ''}`}
          onClick={() => setTool('select')}
          title="Serbest Seçim (S)"
        >
          <LassoIcon />
          <span>Seçim</span>
        </button>

        {tool !== 'select' && (
          <>
            <div className={styles.divider} aria-hidden="true" />

            <div className={styles.sizeSection}>
              <div className={styles.sizeHeader}>
                <span className={styles.sizeLabel}>Boyut</span>
                <span className={styles.sizeValue}>{activeSize}</span>
              </div>
              <input
                type="range"
                className={styles.sizeSlider}
                min={MIN_BRUSH_SIZE}
                max={MAX_BRUSH_SIZE}
                step={1}
                value={activeSize}
                aria-label={tool === 'brush' ? 'Fırça boyutu' : 'Silgi boyutu'}
                onPointerDown={handleSizeSliderPointerDown}
                onChange={(event) => {
                  setToolSize(Number(event.target.value))
                  if (!isDraggingSliderRef.current) {
                    flashSizePreview()
                  }
                }}
                onBlur={() => {
                  if (!isDraggingSliderRef.current) {
                    setSizePreviewVisible(false)
                  }
                }}
              />
            </div>
          </>
        )}
      </div>
    </FloatingPanel>
  )
}
