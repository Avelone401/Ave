import { useRef } from 'react'
import { useDrawingShortcuts } from '@/hooks/useDrawingShortcuts'
import { CanvasSurface, type CanvasSurfaceHandle } from '@/canvas'
import { DrawingToolbar } from './DrawingToolbar'
import styles from './DrawingView.module.css'

export function DrawingView() {
  useDrawingShortcuts()
  const canvasRef = useRef<CanvasSurfaceHandle>(null)

  return (
    <div className={styles.shell}>
      <DrawingToolbar onExport={() => canvasRef.current?.exportPng()} />
      <CanvasSurface ref={canvasRef} className={styles.canvasArea} />
    </div>
  )
}
