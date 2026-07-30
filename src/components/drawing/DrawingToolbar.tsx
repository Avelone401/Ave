import { useDrawingStore } from '@/state'
import styles from './DrawingToolbar.module.css'

type DrawingToolbarProps = {
  onExport: () => void
}

export function DrawingToolbar({ onExport }: DrawingToolbarProps) {
  const tool = useDrawingStore((state) => state.tool)
  const setTool = useDrawingStore((state) => state.setTool)
  const undo = useDrawingStore((state) => state.undo)
  const redo = useDrawingStore((state) => state.redo)
  const canUndo = useDrawingStore((state) => state.strokes.length > 0)
  const canRedo = useDrawingStore((state) => state.redoStack.length > 0)

  return (
    <div className={styles.toolbar}>
      <button
        type="button"
        className={[styles.button, tool === 'brush' && styles.selected].filter(Boolean).join(' ')}
        onClick={() => setTool('brush')}
      >
        Brush
      </button>
      <button
        type="button"
        className={[styles.button, tool === 'eraser' && styles.selected]
          .filter(Boolean)
          .join(' ')}
        onClick={() => setTool('eraser')}
      >
        Eraser
      </button>
      <button type="button" className={styles.button} onClick={undo} disabled={!canUndo}>
        Undo
      </button>
      <button type="button" className={styles.button} onClick={redo} disabled={!canRedo}>
        Redo
      </button>
      <button type="button" className={styles.button} onClick={onExport}>
        Export PNG
      </button>
    </div>
  )
}
