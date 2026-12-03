import { useMemo, useRef } from 'react'
import { useDrawingShortcuts } from '@/hooks/useDrawingShortcuts'
import { CanvasSurface, type CanvasSurfaceHandle } from '@/canvas'
import { useHomeStore, useWorkspaceStore } from '@/state'
import { FocusModeRestoreButton } from '../panels/FocusModeRestoreButton'
import { ColorPickerPanel } from '../panels/ColorPickerPanel'
import { LayersPanel } from '../panels/LayersPanel'
import { QuickMenu } from '../panels/QuickMenu'
import { ToolPanel } from '../panels/ToolPanel'
import { type DrawingMenuActions } from '../window/MenuBar'
import { TitleBar } from '../window/TitleBar'
import styles from './DrawingView.module.css'

export function DrawingView() {
  const canvasRef = useRef<CanvasSurfaceHandle>(null)
  const workspaceRef = useRef<HTMLDivElement>(null)

  const focusMode = useWorkspaceStore((state) => state.focusMode)
  const openNewDocument = useHomeStore((state) => state.openNewDocument)

  const menuActions = useMemo<DrawingMenuActions>(
    () => ({
      onNewDocument: () => openNewDocument(),
      onExport: () => canvasRef.current?.exportPng(),
      onZoomIn: () => canvasRef.current?.zoomIn(),
      onZoomOut: () => canvasRef.current?.zoomOut(),
      onResetZoom: () => canvasRef.current?.resetZoom(),
      onFitView: () => canvasRef.current?.fitToViewport(),
    }),
    [openNewDocument],
  )

  useDrawingShortcuts(menuActions)

  return (
    <div className={styles.shell}>
      {!focusMode && <TitleBar menuActions={menuActions} />}

      <div ref={workspaceRef} className={styles.workspace}>
        <CanvasSurface ref={canvasRef} className={styles.canvasArea} />

        {focusMode ? (
          <FocusModeRestoreButton />
        ) : (
          <>
            <ToolPanel containerRef={workspaceRef} />
            <LayersPanel containerRef={workspaceRef} />
            <ColorPickerPanel containerRef={workspaceRef} />
            <QuickMenu containerRef={workspaceRef} />
          </>
        )}
      </div>
    </div>
  )
}
