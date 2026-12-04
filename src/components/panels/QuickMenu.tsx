import type { RefObject } from 'react'
import { hsvToHex, isIdentityTransform } from '@/domain'
import { useDrawingStore, useWorkspaceStore } from '@/state'
import { FloatingPanel } from './FloatingPanel'
import styles from './QuickMenu.module.css'

type QuickMenuProps = {
  containerRef: RefObject<HTMLDivElement | null>
}

function UndoIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M5.5 4.5L2.5 7.5L5.5 10.5"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M3 7.5H9.5C11.7 7.5 13.5 9.1 13.5 11.2"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
    </svg>
  )
}

function RedoIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M10.5 4.5L13.5 7.5L10.5 10.5"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M13 7.5H6.5C4.3 7.5 2.5 9.1 2.5 11.2"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
    </svg>
  )
}

function BrushIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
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
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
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
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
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

function LayersIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M8 2.5L13.5 5.5L8 8.5L2.5 5.5L8 2.5Z"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <path
        d="M2.5 8.2L8 11.2L13.5 8.2M2.5 10.8L8 13.8L13.5 10.8"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function FocusIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M1.5 8C3 5 5.3 3.5 8 3.5C10.7 3.5 13 5 14.5 8C13 11 10.7 12.5 8 12.5C5.3 12.5 3 11 1.5 8Z"
        stroke="currentColor"
        strokeWidth="1.2"
      />
      <circle cx="8" cy="8" r="1.8" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  )
}

/** Bottom draggable quick action strip following Normal -> Small -> Hidden. */
export function QuickMenu({ containerRef }: QuickMenuProps) {
  const tool = useDrawingStore((state) => state.tool)
  const setTool = useDrawingStore((state) => state.setTool)
  const undo = useDrawingStore((state) => state.undo)
  const redo = useDrawingStore((state) => state.redo)
  const canUndo = useDrawingStore(
    (state) =>
      state.ops.length > 0 ||
      (state.selection !== null && !isIdentityTransform(state.selection.transform)),
  )
  const canRedo = useDrawingStore((state) => state.redoStack.length > 0)
  const currentColor = useDrawingStore((state) => state.currentColor)
  const currentHex = hsvToHex(currentColor)
  const colorMode = useWorkspaceStore((state) => state.panels.color.mode)
  const layersMode = useWorkspaceStore((state) => state.panels.layers.mode)
  const togglePanelVisible = useWorkspaceStore((state) => state.togglePanelVisible)
  const setFocusMode = useWorkspaceStore((state) => state.setFocusMode)

  function renderStrip(showLabels: boolean) {
    return (
      <div className={styles.strip}>
        <button
          type="button"
          className={showLabels ? styles.actionButton : styles.compactButton}
          onClick={undo}
          disabled={!canUndo}
          aria-label="Geri Al"
          title="Geri Al (Ctrl+Z)"
        >
          <UndoIcon />
          {showLabels && <span className={styles.actionLabel}>Geri</span>}
        </button>

        <button
          type="button"
          className={showLabels ? styles.actionButton : styles.compactButton}
          onClick={redo}
          disabled={!canRedo}
          aria-label="İleri Al"
          title="İleri Al (Ctrl+Y)"
        >
          <RedoIcon />
          {showLabels && <span className={styles.actionLabel}>İleri</span>}
        </button>

        <span className={styles.separator} aria-hidden="true" />

        <button
          type="button"
          className={`${showLabels ? styles.actionButton : styles.compactButton} ${
            tool === 'brush' ? styles.selected : ''
          }`}
          onClick={() => setTool('brush')}
          aria-label="Fırça"
          title="Fırça (B)"
        >
          <BrushIcon />
          {showLabels && <span className={styles.actionLabel}>Fırça</span>}
        </button>

        <button
          type="button"
          className={`${showLabels ? styles.actionButton : styles.compactButton} ${
            tool === 'eraser' ? styles.selected : ''
          }`}
          onClick={() => setTool('eraser')}
          aria-label="Silgi"
          title="Silgi (E)"
        >
          <EraserIcon />
          {showLabels && <span className={styles.actionLabel}>Silgi</span>}
        </button>

        <button
          type="button"
          className={`${showLabels ? styles.actionButton : styles.compactButton} ${
            tool === 'select' ? styles.selected : ''
          }`}
          onClick={() => setTool('select')}
          aria-label="Serbest Seçim"
          title="Serbest Seçim (S)"
        >
          <LassoIcon />
          {showLabels && <span className={styles.actionLabel}>Seçim</span>}
        </button>

        <button
          type="button"
          className={`${showLabels ? styles.actionButton : styles.compactButton} ${
            colorMode !== 'hidden' ? styles.panelActive : ''
          }`}
          onClick={() => togglePanelVisible('color')}
          aria-label="Renk"
          title="Renk Paneli (C)"
        >
          <span
            className={styles.colorDot}
            style={{ backgroundColor: currentHex }}
            aria-hidden="true"
          />
          {showLabels && <span className={styles.actionLabel}>Renk</span>}
        </button>

        <button
          type="button"
          className={`${showLabels ? styles.actionButton : styles.compactButton} ${
            layersMode !== 'hidden' ? styles.panelActive : ''
          }`}
          onClick={() => togglePanelVisible('layers')}
          aria-label="Katmanlar"
          title="Katmanlar Paneli (L)"
        >
          <LayersIcon />
          {showLabels && <span className={styles.actionLabel}>Katman</span>}
        </button>

        <span className={styles.separator} aria-hidden="true" />

        <button
          type="button"
          className={showLabels ? styles.actionButton : styles.compactButton}
          onClick={() => setFocusMode(true)}
          aria-label="Odak Modu"
          title="Odak Modu (Tab)"
        >
          <FocusIcon />
          {showLabels && <span className={styles.actionLabel}>Odak</span>}
        </button>
      </div>
    )
  }

  return (
    <FloatingPanel
      id="quick-menu"
      title="Hızlı Menü"
      containerRef={containerRef}
      orientation="horizontal"
      defaultAnchor="bottom-center"
      smallContent={renderStrip(false)}
    >
      {renderStrip(true)}
    </FloatingPanel>
  )
}
