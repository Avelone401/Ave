import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
} from 'react'
import { useDrawingStore } from '@/state'
import { savePng } from '@/platform/files'
import type { Stroke, StrokePoint, ViewTransform } from '@/domain'
import { renderStroke } from './renderStroke'
import styles from './CanvasSurface.module.css'

const CANVAS_SIZE = 2048
const MIN_SCALE = 0.1
const MAX_SCALE = 8

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

type TouchPoint = { x: number; y: number }
type TouchGesture = { midpoint: TouchPoint; distance: number }

export type CanvasSurfaceHandle = {
  exportPng: () => void
  zoomIn: () => void
  zoomOut: () => void
  resetZoom: () => void
  fitToViewport: () => void
}

type CanvasSurfaceProps = {
  className?: string
}

export const CanvasSurface = forwardRef<CanvasSurfaceHandle, CanvasSurfaceProps>(
  function CanvasSurface({ className }, ref) {
    const viewportRef = useRef<HTMLDivElement>(null)
    const committedCanvasRef = useRef<HTMLCanvasElement>(null)
    const activeCanvasRef = useRef<HTMLCanvasElement>(null)
    // Not part of the DOM tree — accumulates strokes the store has permanently
    // capped out of undo history.
    const baseCanvasRef = useRef<HTMLCanvasElement | null>(null)

    const currentStrokeRef = useRef<Stroke | null>(null)
    const activePointerIdRef = useRef<number | null>(null)
    const panPointerIdRef = useRef<number | null>(null)
    const panLastPointRef = useRef<TouchPoint | null>(null)
    const spacePressedRef = useRef(false)
    const touchPointsRef = useRef<Map<number, TouchPoint>>(new Map())
    const gestureRef = useRef<TouchGesture | null>(null)
    const hasFitRef = useRef(false)

    const strokes = useDrawingStore((state) => state.strokes)
    const pendingBake = useDrawingStore((state) => state.pendingBake)
    const view = useDrawingStore((state) => state.view)
    const resetToken = useDrawingStore((state) => state.resetToken)
    const isFirstResetRef = useRef(true)

    function fitToViewport() {
      const el = viewportRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      if (rect.width === 0 || rect.height === 0) return
      hasFitRef.current = true

      const fitScale = clamp(
        (Math.min(rect.width, rect.height) * 0.95) / CANVAS_SIZE,
        MIN_SCALE,
        MAX_SCALE,
      )
      useDrawingStore.getState().setView({
        x: (rect.width - CANVAS_SIZE * fitScale) / 2,
        y: (rect.height - CANVAS_SIZE * fitScale) / 2,
        scale: fitScale,
      })
    }

    function zoomToScale(targetScale: number) {
      const el = viewportRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      if (rect.width === 0 || rect.height === 0) return

      const { view } = useDrawingStore.getState()
      const newScale = clamp(targetScale, MIN_SCALE, MAX_SCALE)
      const center = { x: rect.width / 2, y: rect.height / 2 }
      const anchor = {
        x: (center.x - view.x) / view.scale,
        y: (center.y - view.y) / view.scale,
      }
      useDrawingStore.getState().setView({
        x: center.x - anchor.x * newScale,
        y: center.y - anchor.y * newScale,
        scale: newScale,
      })
    }

    function resetZoom() {
      const el = viewportRef.current
      if (!el) return
      const rect = el.getBoundingClientRect()
      if (rect.width === 0 || rect.height === 0) return

      useDrawingStore.getState().setView({
        x: (rect.width - CANVAS_SIZE) / 2,
        y: (rect.height - CANVAS_SIZE) / 2,
        scale: 1,
      })
    }

    // One-time backing-store setup, sized for device pixel ratio so strokes
    // stay sharp on high-DPI displays.
    useLayoutEffect(() => {
      const dpr = window.devicePixelRatio || 1

      const base = document.createElement('canvas')
      base.width = CANVAS_SIZE * dpr
      base.height = CANVAS_SIZE * dpr
      base.getContext('2d')?.scale(dpr, dpr)
      baseCanvasRef.current = base

      for (const canvas of [committedCanvasRef.current, activeCanvasRef.current]) {
        if (!canvas) continue
        canvas.width = CANVAS_SIZE * dpr
        canvas.height = CANVAS_SIZE * dpr
        canvas.getContext('2d')?.scale(dpr, dpr)
      }
    }, [])

    // Fit the fixed 2048x2048 canvas into whatever viewport we're given, once.
    useLayoutEffect(() => {
      if (hasFitRef.current) return
      fitToViewport()
    }, [])

    // A new document (drawingStore.reset()) bumps resetToken. Runs as a layout
    // effect — before the passive stroke-redraw effect below — so the base
    // canvas is already cleared by the time that effect paints, with no flash
    // of the previous document's baked-in strokes.
    useLayoutEffect(() => {
      if (isFirstResetRef.current) {
        isFirstResetRef.current = false
        return
      }
      baseCanvasRef.current?.getContext('2d')?.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE)
      activeCanvasRef.current?.getContext('2d')?.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE)
      hasFitRef.current = false
      fitToViewport()
    }, [resetToken])

    // Committed canvas: redrawn only when the stroke list (or the bake queue)
    // changes, never on a render loop.
    useEffect(() => {
      const committedCtx = committedCanvasRef.current?.getContext('2d')
      const base = baseCanvasRef.current
      if (!committedCtx || !base) return

      if (pendingBake.length > 0) {
        const baseCtx = base.getContext('2d')
        if (baseCtx) {
          for (const baked of pendingBake) renderStroke(baseCtx, baked)
        }
        useDrawingStore.getState().clearPendingBake()
      }

      committedCtx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE)
      committedCtx.drawImage(base, 0, 0, CANVAS_SIZE, CANVAS_SIZE)
      for (const stroke of strokes) renderStroke(committedCtx, stroke)
    }, [strokes, pendingBake])

    // Non-passive wheel listener so we can preventDefault the page zoom/scroll.
    useEffect(() => {
      const el = viewportRef.current
      if (!el) return

      function handleWheel(event: WheelEvent) {
        event.preventDefault()
        const { view } = useDrawingStore.getState()
        const factor = Math.exp(-event.deltaY * 0.001)
        const newScale = clamp(view.scale * factor, MIN_SCALE, MAX_SCALE)
        const rect = el!.getBoundingClientRect()
        const viewportPoint = { x: event.clientX - rect.left, y: event.clientY - rect.top }
        const anchor = {
          x: (viewportPoint.x - view.x) / view.scale,
          y: (viewportPoint.y - view.y) / view.scale,
        }
        useDrawingStore.getState().setView({
          x: viewportPoint.x - anchor.x * newScale,
          y: viewportPoint.y - anchor.y * newScale,
          scale: newScale,
        })
      }

      el.addEventListener('wheel', handleWheel, { passive: false })
      return () => el.removeEventListener('wheel', handleWheel)
    }, [])

    // Space-to-pan modifier tracking for desktop mouse/pen navigation.
    useEffect(() => {
      function isTextInput(target: EventTarget | null) {
        return (
          target instanceof HTMLTextAreaElement ||
          (target instanceof HTMLInputElement && target.type !== 'range') ||
          (target instanceof HTMLElement && target.isContentEditable)
        )
      }

      function handleKeyDown(event: KeyboardEvent) {
        if (event.code !== 'Space' || isTextInput(event.target)) return
        event.preventDefault()
        if (!spacePressedRef.current) {
          spacePressedRef.current = true
          viewportRef.current?.classList.add(styles.panReady)
        }
      }

      function clearSpacePan() {
        if (!spacePressedRef.current) return
        spacePressedRef.current = false
        viewportRef.current?.classList.remove(styles.panReady)
      }

      function handleKeyUp(event: KeyboardEvent) {
        if (event.code === 'Space') clearSpacePan()
      }

      window.addEventListener('keydown', handleKeyDown)
      window.addEventListener('keyup', handleKeyUp)
      window.addEventListener('blur', clearSpacePan)
      return () => {
        window.removeEventListener('keydown', handleKeyDown)
        window.removeEventListener('keyup', handleKeyUp)
        window.removeEventListener('blur', clearSpacePan)
      }
    }, [])

    function getViewportPoint(clientX: number, clientY: number): TouchPoint {
      const rect = viewportRef.current!.getBoundingClientRect()
      return { x: clientX - rect.left, y: clientY - rect.top }
    }

    function screenToCanvasPoint(clientX: number, clientY: number) {
      const { view } = useDrawingStore.getState()
      const point = getViewportPoint(clientX, clientY)
      return {
        x: (point.x - view.x) / view.scale,
        y: (point.y - view.y) / view.scale,
      }
    }

    function redrawActiveStroke() {
      const activeCtx = activeCanvasRef.current?.getContext('2d')
      const stroke = currentStrokeRef.current
      if (!activeCtx || !stroke) return

      activeCtx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE)
      if (stroke.tool === 'eraser' && committedCanvasRef.current) {
        // Preview the erase against a copy of the committed content — erasing
        // on an empty active layer would show nothing happening.
        activeCtx.drawImage(committedCanvasRef.current, 0, 0, CANVAS_SIZE, CANVAS_SIZE)
      }
      renderStroke(activeCtx, stroke)
    }

    function applyTouchGesture(midpoint: TouchPoint, distance: number) {
      const gesture = gestureRef.current
      if (!gesture) {
        gestureRef.current = { midpoint, distance }
        return
      }

      const { view } = useDrawingStore.getState()
      const previousViewportPoint = getViewportPoint(gesture.midpoint.x, gesture.midpoint.y)
      const anchor = {
        x: (previousViewportPoint.x - view.x) / view.scale,
        y: (previousViewportPoint.y - view.y) / view.scale,
      }

      const scaleFactor = gesture.distance > 0 ? distance / gesture.distance : 1
      const newScale = clamp(view.scale * scaleFactor, MIN_SCALE, MAX_SCALE)
      const currentViewportPoint = getViewportPoint(midpoint.x, midpoint.y)

      const newView: ViewTransform = {
        x: currentViewportPoint.x - anchor.x * newScale,
        y: currentViewportPoint.y - anchor.y * newScale,
        scale: newScale,
      }
      useDrawingStore.getState().setView(newView)
      gestureRef.current = { midpoint, distance }
    }

    function handlePointerDown(event: React.PointerEvent<HTMLDivElement>) {
      if (event.pointerType === 'touch') {
        touchPointsRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
        if (touchPointsRef.current.size === 2) {
          const [a, b] = Array.from(touchPointsRef.current.values())
          gestureRef.current = {
            midpoint: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
            distance: Math.hypot(a.x - b.x, a.y - b.y),
          }
        } else {
          gestureRef.current = null
        }
        return
      }

      if (
        panPointerIdRef.current === null &&
        activePointerIdRef.current === null &&
        (event.button === 1 || (event.button === 0 && spacePressedRef.current))
      ) {
        event.preventDefault()
        event.currentTarget.setPointerCapture(event.pointerId)
        panPointerIdRef.current = event.pointerId
        panLastPointRef.current = { x: event.clientX, y: event.clientY }
        viewportRef.current?.classList.add(styles.panning)
        return
      }

      if (event.button !== 0) return
      if (activePointerIdRef.current !== null || panPointerIdRef.current !== null) return
      event.currentTarget.setPointerCapture(event.pointerId)
      activePointerIdRef.current = event.pointerId

      const { tool, brushConfig, eraserConfig } = useDrawingStore.getState()
      if (tool === 'eraser') {
        // The active canvas already shows a full copy of the committed layer
        // with the erase punched into it (see redrawActiveStroke). If the
        // committed layer stays visible underneath, its untouched pixels show
        // straight through that transparent hole — hide it for the drag.
        committedCanvasRef.current?.classList.add(styles.hidden)
      }
      const brush = { ...(tool === 'brush' ? brushConfig : eraserConfig) }
      const point: StrokePoint = {
        ...screenToCanvasPoint(event.clientX, event.clientY),
        pressure: event.pressure || 0.5,
      }
      currentStrokeRef.current = {
        id: `stroke-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        tool,
        brush,
        points: [point],
      }
      redrawActiveStroke()
    }

    function handlePointerMove(event: React.PointerEvent<HTMLDivElement>) {
      if (event.pointerType === 'touch') {
        if (!touchPointsRef.current.has(event.pointerId)) return
        touchPointsRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
        if (touchPointsRef.current.size !== 2) return
        const [a, b] = Array.from(touchPointsRef.current.values())
        applyTouchGesture(
          { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
          Math.hypot(a.x - b.x, a.y - b.y),
        )
        return
      }

      if (panPointerIdRef.current === event.pointerId && panLastPointRef.current) {
        const dx = event.clientX - panLastPointRef.current.x
        const dy = event.clientY - panLastPointRef.current.y
        const { view } = useDrawingStore.getState()
        useDrawingStore.getState().setView({
          ...view,
          x: view.x + dx,
          y: view.y + dy,
        })
        panLastPointRef.current = { x: event.clientX, y: event.clientY }
        return
      }

      if (activePointerIdRef.current !== event.pointerId || !currentStrokeRef.current) return

      const native = event.nativeEvent
      const coalescedEvents = native.getCoalescedEvents?.() ?? []
      const events = coalescedEvents.length > 0 ? coalescedEvents : [native]
      for (const coalesced of events) {
        currentStrokeRef.current.points.push({
          ...screenToCanvasPoint(coalesced.clientX, coalesced.clientY),
          pressure: coalesced.pressure || 0.5,
        })
      }
      redrawActiveStroke()
    }

    function handlePointerUp(event: React.PointerEvent<HTMLDivElement>) {
      if (event.pointerType === 'touch') {
        touchPointsRef.current.delete(event.pointerId)
        gestureRef.current = null
        return
      }

      if (panPointerIdRef.current === event.pointerId) {
        panPointerIdRef.current = null
        panLastPointRef.current = null
        viewportRef.current?.classList.remove(styles.panning)
        return
      }

      if (activePointerIdRef.current !== event.pointerId) return
      activePointerIdRef.current = null
      committedCanvasRef.current?.classList.remove(styles.hidden)

      const stroke = currentStrokeRef.current
      currentStrokeRef.current = null
      activeCanvasRef.current?.getContext('2d')?.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE)

      if (stroke && stroke.points.length > 0) {
        useDrawingStore.getState().commitStroke(stroke)
      }
    }

    useImperativeHandle(
      ref,
      () => ({
        zoomIn: () => zoomToScale(useDrawingStore.getState().view.scale * 1.25),
        zoomOut: () => zoomToScale(useDrawingStore.getState().view.scale / 1.25),
        resetZoom,
        fitToViewport,
        exportPng: () => {
          const committed = committedCanvasRef.current
          if (!committed) return

          const exportCanvas = document.createElement('canvas')
          exportCanvas.width = committed.width
          exportCanvas.height = committed.height
          const ctx = exportCanvas.getContext('2d')
          if (!ctx) return

          ctx.fillStyle = '#ffffff'
          ctx.fillRect(0, 0, exportCanvas.width, exportCanvas.height)
          ctx.drawImage(committed, 0, 0)

          exportCanvas.toBlob((blob) => {
            if (!blob) return
            void blob.arrayBuffer().then((buffer) => savePng(new Uint8Array(buffer), 'cizim.png'))
          }, 'image/png')
        },
      }),
      [],
    )

    return (
      <div
        ref={viewportRef}
        className={[styles.viewport, className].filter(Boolean).join(' ')}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
      >
        <div
          className={styles.stage}
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}
        >
          <canvas ref={committedCanvasRef} className={styles.canvas} />
          <canvas ref={activeCanvasRef} className={styles.canvas} />
        </div>
      </div>
    )
  },
)
