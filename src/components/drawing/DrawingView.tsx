import { useCallback, useMemo, useRef, useState } from 'react'
import { useAutosave } from '@/hooks/useAutosave'
import { useDocumentActions } from '@/hooks/useDocumentActions'
import { useDrawingShortcuts } from '@/hooks/useDrawingShortcuts'
import {
  CanvasSurface,
  EffectPreviewEngine,
  type CanvasSurfaceHandle,
} from '@/canvas'
import { findEffectById, type EffectBankId, type LastAppliedEffect } from '@/domain'
import { useDrawingStore, useHomeStore, useWorkspaceStore } from '@/state'
import { EffectsStudioModal } from '../effects/EffectsStudioModal'
import { UpscaleModal } from '../effects/UpscaleModal'
import { LayerIsolationBar } from './LayerIsolationBar'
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
  const newDocDialogOpen = useHomeStore((state) => state.newDocDialogOpen)
  const docActions = useDocumentActions(canvasRef)

  const [effectsOpen, setEffectsOpen] = useState(false)
  const [upscaleOpen, setUpscaleOpen] = useState(false)
  const [upscaleScope, setUpscaleScope] = useState<'document' | 'layer'>('document')
  const [effectLaunchOpts, setEffectLaunchOpts] = useState<{
    bankId?: EffectBankId
    effectId?: string
    categoryId?: string
  }>({})
  const [lastEffect, setLastEffect] = useState<LastAppliedEffect | null>(null)

  useAutosave(canvasRef)

  const handleOpenEffectsStudio = useCallback(
    (opts?: { bankId?: EffectBankId; effectId?: string; categoryId?: string }) => {
      setEffectLaunchOpts(opts ?? {})
      setEffectsOpen(true)
    },
    [],
  )

  const handleRepeatLastEffect = useCallback(async () => {
    if (!lastEffect) return
    const def = findEffectById(lastEffect.effectId)
    const captured = canvasRef.current?.captureEffectTarget()
    if (!def || !captured || captured.locked) return

    const engine = new EffectPreviewEngine(captured)
    try {
      const fullPixels = await engine.renderFullResolution(
        def,
        lastEffect.params,
        lastEffect.mix,
      )
      canvasRef.current?.applyEffectResult(
        captured.layerId,
        captured.width,
        captured.height,
        fullPixels,
        captured.selectionMask,
        captured.pixels,
      )
      useWorkspaceStore.getState().recordRecentEffect(def.id)
    } catch (err) {
      console.error('Son efekt tekrarlanamadı:', err)
    } finally {
      engine.dispose()
    }
  }, [lastEffect])

  const handleOpenUpscale = useCallback((scope: 'document' | 'layer') => {
    setUpscaleScope(scope)
    setUpscaleOpen(true)
  }, [])

  const lastEffectLabel = useMemo(() => {
    if (!lastEffect) return null
    return findEffectById(lastEffect.effectId)?.name ?? null
  }, [lastEffect])

  const menuActions = useMemo<DrawingMenuActions>(
    () => ({
      ...docActions,
      onExportSvgDocument: () => canvasRef.current?.exportSvg('document'),
      onExportSvgLayer: () => canvasRef.current?.exportSvg('layer'),
      onZoomIn: () => canvasRef.current?.zoomIn(),
      onZoomOut: () => canvasRef.current?.zoomOut(),
      onResetZoom: () => canvasRef.current?.resetZoom(),
      onFitView: () => canvasRef.current?.fitToViewport(),
      onCut: () => canvasRef.current?.cutSelection(),
      onCopy: () => canvasRef.current?.copySelection(),
      onPaste: () => canvasRef.current?.pasteClipboard(),
      onDeleteSelection: () => canvasRef.current?.deleteSelection(),
      onInvertSelection: () => canvasRef.current?.invertSelection(),
      onSelectSubject: () => canvasRef.current?.selectSubject(),
      onScanObjects: () => {
        useDrawingStore.getState().setTool('object-select')
        canvasRef.current?.scanSceneObjects()
      },
      onRefineSelection: () => canvasRef.current?.refineSelection(),
      onDeselect: () => canvasRef.current?.applySelectionTransform(),
      onOpenEffectsStudio: handleOpenEffectsStudio,
      onRepeatLastEffect: () => {
        void handleRepeatLastEffect()
      },
      lastEffectLabel,
      onQuickInvert: () => canvasRef.current?.runQuickEffect('local:invert'),
      onQuickGrayscale: () => canvasRef.current?.runQuickEffect('local:grayscale'),
      onDefringe: () => canvasRef.current?.defringeActiveLayer(),
      onRemoveBackground: () => canvasRef.current?.removeBackgroundActiveLayer(),
      onMergeLayerDown: () => canvasRef.current?.mergeActiveLayerDown(),
      onOpenUpscale: handleOpenUpscale,
    }),
    [
      docActions,
      handleOpenEffectsStudio,
      handleOpenUpscale,
      handleRepeatLastEffect,
      lastEffectLabel,
    ],
  )

  const selectionActions = useMemo<SelectionContextActions>(
    () => ({
      onStartMode: (mode) => canvasRef.current?.startSelectionMode(mode),
      onUpdateTransform: (patch) => canvasRef.current?.updateSelectionTransform(patch),
      onResetTransform: () => canvasRef.current?.resetSelectionTransform(),
      onCut: () => canvasRef.current?.cutSelection(),
      onCopy: () => canvasRef.current?.copySelection(),
      onPaste: () => canvasRef.current?.pasteClipboard(),
      onDelete: () => canvasRef.current?.deleteSelection(),
      onSeparateLayer: () => canvasRef.current?.separateSelectionToNewLayer(),
      onCopyToNewLayer: () => canvasRef.current?.copySelectionToNewLayer(),
      onInvert: () => canvasRef.current?.invertSelection(),
      onExpand: () => canvasRef.current?.expandSelection(),
      onContract: () => canvasRef.current?.contractSelection(),
      onRefineEdge: () => canvasRef.current?.refineSelection(),
      onDefringe: () => canvasRef.current?.defringeActiveLayer(),
      onFlip: () => canvasRef.current?.flipSelection(),
      onApply: () => canvasRef.current?.applySelectionTransform(),
      onCancel: () => canvasRef.current?.cancelSelection(),
    }),
    [],
  )

  useDrawingShortcuts({
    ...menuActions,
    disabled: effectsOpen || newDocDialogOpen || upscaleOpen,
    onOpenEffectsStudio: () => handleOpenEffectsStudio(),
    onApplySelection: () => canvasRef.current?.applySelectionTransform(),
    onCancelSelection: () => canvasRef.current?.cancelSelection(),
    onNudgeSelection: (dx, dy) => canvasRef.current?.nudgeSelection(dx, dy),
  })

  return (
    <div className={styles.shell}>
      {!focusMode && <TitleBar menuActions={menuActions} />}
      <LayerIsolationBar />

      <div ref={workspaceRef} className={styles.workspace}>
        <CanvasSurface ref={canvasRef} className={styles.canvasArea} />

        {focusMode ? (
          <FocusModeRestoreButton />
        ) : (
          <>
            <ToolPanel
              containerRef={workspaceRef}
              onDefringe={() => canvasRef.current?.defringeActiveLayer()}
              onRemoveBackground={() => canvasRef.current?.removeBackgroundActiveLayer()}
              onSelectSubject={() => canvasRef.current?.selectSubject()}
              onScanObjects={() => canvasRef.current?.scanSceneObjects()}
            />
            <BrushPanel containerRef={workspaceRef} />
            <SelectionContextPanel containerRef={workspaceRef} actions={selectionActions} />
            <LayersPanel
              containerRef={workspaceRef}
              onMergeDown={() => canvasRef.current?.mergeActiveLayerDown()}
            />
            <ColorPickerPanel containerRef={workspaceRef} />
            <QuickMenu containerRef={workspaceRef} />
          </>
        )}
      </div>

      <EffectsStudioModal
        open={effectsOpen}
        initialBankId={effectLaunchOpts.bankId}
        initialEffectId={effectLaunchOpts.effectId}
        initialCategory={effectLaunchOpts.categoryId}
        canvasRef={canvasRef}
        onClose={() => setEffectsOpen(false)}
        onApplied={(last) => setLastEffect(last)}
      />

      <UpscaleModal
        open={upscaleOpen}
        initialScope={upscaleScope}
        canvasRef={canvasRef}
        onClose={() => setUpscaleOpen(false)}
      />
    </div>
  )
}
