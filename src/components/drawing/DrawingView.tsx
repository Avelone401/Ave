import { useMemo, useRef } from 'react'
import { useAutosave } from '@/hooks/useAutosave'
import { useDocumentActions } from '@/hooks/useDocumentActions'
import { useDrawingShortcuts } from '@/hooks/useDrawingShortcuts'
import { CanvasSurface, type CanvasSurfaceHandle } from '@/canvas'
import { useWorkspaceStore } from '@/state'
import { BrushPanel } from '../panels/BrushPanel'
import { ColorPickerPanel } from '../panels/ColorPickerPanel'
import { FocusModeRestoreButton } from '../panels/FocusModeRestoreButton'
import { LayersPanel } from '../panels/LayersPanel'
import { QuickMenu } from '../panels/QuickMenu'
import {
  SelectionContextPanel,
  type SelectionContextActions,
} from '../panels/SelectionContextPanel'
import { ToolPanel } from '../panels/ToolPanel'
import { type DrawingMenuActions } from '../window/MenuBar'
import { TitleBar } from '../window/TitleBar'
import styles from './DrawingView.module.css'

export function DrawingView() {
  const canvasRef = useRef<CanvasSurfaceHandle>(null)
  const workspaceRef = useRef<HTMLDivElement>(null)

  const focusMode = useWorkspaceStore((state) => state.focusMode)
  const docActions = useDocumentActions(canvasRef)

  useAutosave(canvasRef)

  const menuActions = useMemo<DrawingMenuActions>(
    () => ({
      ...docActions,
      onZoomIn: () => canvasRef.current?.zoomIn(),
      onZoomOut: () => canvasRef.current?.zoomOut(),
      onResetZoom: () => canvasRef.current?.resetZoom(),
      onFitView: () => canvasRef.current?.fitToViewport(),
      onCut: () => canvasRef.current?.cutSelection(),
      onCopy: () => canvasRef.current?.copySelection(),
      onPaste: () => canvasRef.current?.pasteClipboard(),
      onDeleteSelection: () => canvasRef.current?.deleteSelection(),
      onInvertSelection: () => canvasRef.current?.invertSelection(),
      onDeselect: () => canvasRef.current?.applySelectionTransform(),
    }),
    [docActions],
  )

  const selectionActions = useMemo<SelectionContextActions>(
    () => ({
      onStartMode: (mode) => canvasRef.current?.startSelectionMode(mode),
      onCut: () => canvasRef.current?.cutSelection(),
      onCopy: () => canvasRef.current?.copySelection(),
      onPaste: () => canvasRef.current?.pasteClipboard(),
      onDelete: () => canvasRef.current?.deleteSelection(),
      onSeparateLayer: () => canvasRef.current?.separateSelectionToNewLayer(),
      onCopyToNewLayer: () => canvasRef.current?.copySelectionToNewLayer(),
      onInvert: () => canvasRef.current?.invertSelection(),
      onExpand: () => canvasRef.current?.expandSelection(),
      onContract: () => canvasRef.current?.contractSelection(),
      onFlip: () => canvasRef.current?.flipSelection(),
      onApply: () => canvasRef.current?.applySelectionTransform(),
      onCancel: () => canvasRef.current?.cancelSelection(),
    }),
    [],
  )

  useDrawingShortcuts({
    ...menuActions,
    onApplySelection: () => canvasRef.current?.applySelectionTransform(),
    onCancelSelection: () => canvasRef.current?.cancelSelection(),
  })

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
            <BrushPanel containerRef={workspaceRef} />
            <SelectionContextPanel containerRef={workspaceRef} actions={selectionActions} />
            <LayersPanel containerRef={workspaceRef} />
            <ColorPickerPanel containerRef={workspaceRef} />
            <QuickMenu containerRef={workspaceRef} />
          </>
        )}
      </div>
    </div>
  )
}
