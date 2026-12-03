import { useDrawingStore, useHomeStore } from '@/state'
import styles from './DrawingToolbar.module.css'

type DrawingToolbarProps = {
  onExport: () => void
}

function classes(...values: Array<string | false | undefined>) {
  return values.filter(Boolean).join(' ')
}

export function DrawingToolbar({ onExport }: DrawingToolbarProps) {
  const goHome = useHomeStore((state) => state.goHome)
  const tool = useDrawingStore((state) => state.tool)
  const setTool = useDrawingStore((state) => state.setTool)
  const undo = useDrawingStore((state) => state.undo)
  const redo = useDrawingStore((state) => state.redo)
  const canUndo = useDrawingStore((state) => state.strokes.length > 0)
  const canRedo = useDrawingStore((state) => state.redoStack.length > 0)

  return (
    <div className={styles.toolbar}>
      <button type="button" className={styles.button} onClick={goHome}>
        Ana Menü
      </button>

      <span className={styles.separator} aria-hidden="true" />

      <button
        type="button"
        className={classes(styles.button, tool === 'brush' && styles.selected)}
        onClick={() => setTool('brush')}
      >
        Fırça
      </button>
      <button
        type="button"
        className={classes(styles.button, tool === 'eraser' && styles.selected)}
        onClick={() => setTool('eraser')}
      >
        Silgi
      </button>

      <span className={styles.separator} aria-hidden="true" />

      <button type="button" className={styles.button} onClick={undo} disabled={!canUndo}>
        Geri Al
      </button>
      <button type="button" className={styles.button} onClick={redo} disabled={!canRedo}>
        İleri Al
      </button>

      <span className={styles.separator} aria-hidden="true" />

      <button type="button" className={styles.button} onClick={onExport}>
        PNG Dışa Aktar
      </button>
    </div>
  )
}
