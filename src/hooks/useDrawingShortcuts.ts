import { useEffect, useRef } from 'react'
import { isIdentityTransform, stepBrushSize } from '@/domain'
import { useDrawingStore, useWorkspaceStore } from '@/state'

export type DrawingShortcutActions = {
  disabled?: boolean
  onNewDocument?: () => void
  onOpen?: () => void
  onImportImage?: () => void
  onSave?: () => void
  onSaveAs?: () => void
  onExport?: () => void
  onExportJpeg?: () => void
  onZoomIn?: () => void
  onZoomOut?: () => void
  onResetZoom?: () => void
  onFitView?: () => void
  onCut?: () => void
  onCopy?: () => void
  onPaste?: () => void
  onDeleteSelection?: () => void
  onInvertSelection?: () => void
  onDeselect?: () => void
  onApplySelection?: () => void
  onCancelSelection?: () => void
  onNudgeSelection?: (dx: number, dy: number) => void
  onMergeLayerDown?: () => void
  onOpenEffectsStudio?: () => void
}

function isTextInputTarget(target: EventTarget | null): boolean {
  if (target instanceof HTMLTextAreaElement) return true
  if (target instanceof HTMLInputElement && target.type !== 'range') return true
  if (target instanceof HTMLElement && target.isContentEditable) return true
  return false
}

export function useDrawingShortcuts(actions: DrawingShortcutActions = {}) {
  const actionsRef = useRef(actions)
  actionsRef.current = actions

  const setTool = useDrawingStore((state) => state.setTool)
  const undo = useDrawingStore((state) => state.undo)
  const redo = useDrawingStore((state) => state.redo)

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (actionsRef.current.disabled) return
      if (isTextInputTarget(event.target)) return

      const lower = event.key.toLowerCase()
      const hasPrimaryMod = (event.ctrlKey || event.metaKey) && !event.altKey

      if (hasPrimaryMod) {
        const isZ =
          lower === 'z' ||
          event.key === '\u001a' ||
          (event.code === 'KeyZ' && !/^[a-z]$/i.test(event.key))
        const isY =
          lower === 'y' ||
          event.key === '\u0019' ||
          (event.code === 'KeyY' && !/^[a-z]$/i.test(event.key))

        if (isZ && !event.shiftKey) {
          event.preventDefault()
          event.stopPropagation()
          undo()
          return
        }
        if (isY || (isZ && event.shiftKey)) {
          event.preventDefault()
          event.stopPropagation()
          redo()
          return
        }
        if (lower === 'x') {
          if (useDrawingStore.getState().selection) {
            event.preventDefault()
            actionsRef.current.onCut?.()
          }
          return
        }
        if (lower === 'c') {
          if (useDrawingStore.getState().selection) {
            event.preventDefault()
            actionsRef.current.onCopy?.()
          }
          return
        }
        if (lower === 'v') {
          if (useDrawingStore.getState().clipboard) {
            event.preventDefault()
            actionsRef.current.onPaste?.()
          }
          return
        }
        if (lower === 'd') {
          if (useDrawingStore.getState().selection) {
            event.preventDefault()
            actionsRef.current.onDeselect?.()
          }
          return
        }
        if (lower === 'n' && event.shiftKey) {
          event.preventDefault()
          useDrawingStore.getState().addLayer()
          return
        }
        if (lower === 'n') {
          event.preventDefault()
          actionsRef.current.onNewDocument?.()
          return
        }
        if (lower === 'o') {
          event.preventDefault()
          actionsRef.current.onOpen?.()
          return
        }
        if (lower === 'i' && event.shiftKey) {
          if (useDrawingStore.getState().selection) {
            event.preventDefault()
            actionsRef.current.onInvertSelection?.()
          }
          return
        }
        if (lower === 'i') {
          event.preventDefault()
          actionsRef.current.onImportImage?.()
          return
        }
        if (lower === 'm' && !event.shiftKey) {
          event.preventDefault()
          actionsRef.current.onMergeLayerDown?.()
          return
        }
        if (lower === 'f' && event.shiftKey) {
          event.preventDefault()
          actionsRef.current.onOpenEffectsStudio?.()
          return
        }
        if (lower === 's' && event.shiftKey) {
          event.preventDefault()
          actionsRef.current.onSaveAs?.()
          return
        }
        if (lower === 's') {
          event.preventDefault()
          actionsRef.current.onSave?.()
          return
        }
        if (lower === 'e' && event.shiftKey) {
          event.preventDefault()
          actionsRef.current.onExportJpeg?.()
          return
        }
        if (lower === 'e') {
          event.preventDefault()
          actionsRef.current.onExport?.()
          return
        }
        if (event.key === '0') {
          event.preventDefault()
          actionsRef.current.onResetZoom?.()
          return
        }
        if (event.key === '1') {
          event.preventDefault()
          actionsRef.current.onFitView?.()
          return
        }
        if (event.key === '=' || event.key === '+') {
          event.preventDefault()
          actionsRef.current.onZoomIn?.()
          return
        }
        if (event.key === '-') {
          event.preventDefault()
          actionsRef.current.onZoomOut?.()
          return
        }
      }

      // Check [ and ] before modifier rejection: on Turkish Q keyboards they
      // require AltGr (which browsers report as ctrlKey + altKey).
      if (event.key === '[' || event.key === ']') {
        event.preventDefault()
        const { tool, brushConfig, eraserConfig, setToolSize, flashSizePreview } =
          useDrawingStore.getState()
        if (tool !== 'brush' && tool !== 'eraser') return
        const currentSize = tool === 'brush' ? brushConfig.size : eraserConfig.size
        setToolSize(stepBrushSize(currentSize, event.key === ']' ? 1 : -1))
        flashSizePreview()
        return
      }

      if (event.ctrlKey || event.metaKey || event.altKey) return

      if (
        event.key === 'ArrowUp' ||
        event.key === 'ArrowDown' ||
        event.key === 'ArrowLeft' ||
        event.key === 'ArrowRight'
      ) {
        if (useDrawingStore.getState().selection) {
          event.preventDefault()
          const step = event.shiftKey ? 10 : 1
          const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0
          const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0
          actionsRef.current.onNudgeSelection?.(dx, dy)
        }
        return
      }

      if (event.key === 'Tab') {
        event.preventDefault()
        useWorkspaceStore.getState().toggleFocusMode()
        return
      }

      if (event.key === 'Escape') {
        if (useWorkspaceStore.getState().focusMode) {
          event.preventDefault()
          useWorkspaceStore.getState().setFocusMode(false)
          return
        }
        if (useDrawingStore.getState().selection) {
          event.preventDefault()
          actionsRef.current.onCancelSelection?.()
        }
        return
      }

      if (event.key === 'Enter') {
        const sel = useDrawingStore.getState().selection
        if (sel && !isIdentityTransform(sel.transform)) {
          event.preventDefault()
          actionsRef.current.onApplySelection?.()
        }
        return
      }

      if (event.key === 'Delete' || event.key === 'Backspace') {
        if (useDrawingStore.getState().selection) {
          event.preventDefault()
          actionsRef.current.onDeleteSelection?.()
        }
        return
      }

      if (lower === 'b') {
        setTool('brush')
        return
      }

      if (lower === 'e') {
        setTool('eraser')
        return
      }

      if (lower === 'g') {
        setTool('fill')
        return
      }

      if (lower === 'i') {
        setTool('eyedropper')
        return
      }

      if (lower === 's') {
        setTool('select')
        return
      }

      if (lower === 'w') {
        setTool('wand')
        return
      }

      if (lower === 'o') {
        setTool('object-select')
        return
      }

      if (lower === 'c') {
        useWorkspaceStore.getState().togglePanelVisible('color')
        return
      }

      if (lower === 'l') {
        useWorkspaceStore.getState().togglePanelVisible('layers')
        return
      }

      if (lower === 'f') {
        useWorkspaceStore.getState().togglePanelVisible('brushes')
        return
      }

      if (lower === 'q') {
        useWorkspaceStore.getState().togglePanelVisible('quick-menu')
      }
    }

    window.addEventListener('keydown', handleKeyDown, true)
    return () => window.removeEventListener('keydown', handleKeyDown, true)
  }, [setTool, undo, redo])
}
