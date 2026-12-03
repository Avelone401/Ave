import { useEffect, useRef } from 'react'
import { stepBrushSize } from '@/domain'
import { useDrawingStore, useWorkspaceStore } from '@/state'

export type DrawingShortcutActions = {
  onExport?: () => void
  onNewDocument?: () => void
  onZoomIn?: () => void
  onZoomOut?: () => void
  onResetZoom?: () => void
  onFitView?: () => void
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
      if (isTextInputTarget(event.target)) return

      const lower = event.key.toLowerCase()

      if (event.ctrlKey || event.metaKey) {
        if (lower === 'z' && !event.shiftKey) {
          event.preventDefault()
          undo()
          return
        }
        if (lower === 'y' || (lower === 'z' && event.shiftKey)) {
          event.preventDefault()
          redo()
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
        const { tool, brushConfig, eraserConfig, setToolSize } = useDrawingStore.getState()
        const currentSize = tool === 'brush' ? brushConfig.size : eraserConfig.size
        setToolSize(stepBrushSize(currentSize, event.key === ']' ? 1 : -1))
        return
      }

      if (event.ctrlKey || event.metaKey || event.altKey) return

      if (event.key === 'Tab') {
        event.preventDefault()
        useWorkspaceStore.getState().toggleFocusMode()
        return
      }

      if (event.key === 'Escape') {
        if (useWorkspaceStore.getState().focusMode) {
          event.preventDefault()
          useWorkspaceStore.getState().setFocusMode(false)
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

      if (lower === 'c') {
        useWorkspaceStore.getState().togglePanelVisible('color')
        return
      }

      if (lower === 'l') {
        useWorkspaceStore.getState().togglePanelVisible('layers')
        return
      }

      if (lower === 'q') {
        useWorkspaceStore.getState().togglePanelVisible('quick-menu')
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [setTool, undo, redo])
}
