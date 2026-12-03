import { useEffect } from 'react'
import { stepBrushSize } from '@/domain'
import { useDrawingStore } from '@/state'

function isTextInputTarget(target: EventTarget | null): boolean {
  if (target instanceof HTMLTextAreaElement) return true
  if (target instanceof HTMLInputElement && target.type !== 'range') return true
  if (target instanceof HTMLElement && target.isContentEditable) return true
  return false
}

export function useDrawingShortcuts() {
  const setTool = useDrawingStore((state) => state.setTool)
  const undo = useDrawingStore((state) => state.undo)
  const redo = useDrawingStore((state) => state.redo)

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (isTextInputTarget(event.target)) return

      if (event.ctrlKey && event.key.toLowerCase() === 'z') {
        event.preventDefault()
        undo()
        return
      }

      if (event.ctrlKey && event.key.toLowerCase() === 'y') {
        event.preventDefault()
        redo()
        return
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

      if (event.key.toLowerCase() === 'b') {
        setTool('brush')
        return
      }

      if (event.key.toLowerCase() === 'e') {
        setTool('eraser')
      }
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [setTool, undo, redo])
}
