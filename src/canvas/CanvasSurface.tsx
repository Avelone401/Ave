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

function createOffscreenCanvas(dpr: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = CANVAS_SIZE * dpr
  canvas.height = CANVAS_SIZE * dpr
  canvas.getContext('2d')?.scale(dpr, dpr)
  return canvas
}

function disposeCanvasMap(map: Map<string, HTMLCanvasElement>) {
  for (const canvas of map.values()) {
    canvas.width = 0
    canvas.height = 0
  }
  map.clear()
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
    const previewLayerCanvasRef = useRef<HTMLCanvasElement | null>(null)
    const baseCanvasesRef = useRef<Map<string, HTMLCanvasElement>>(new Map())
    const layerCanvasesRef = useRef<Map<string, HTMLCanvasElement>>(new Map())
    const dprRef = useRef(1)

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
    const layers = useDrawingStore((state) => state.layers)
    const view = useDrawingStore((state) => state.view)
    const resetToken = useDrawingStore((state) => state.resetToken)
    const isFirstResetRef = useRef(true)

    function ensureCanvas(map: Map<string, HTMLCanvasElement>, layerId: string) {
      let canvas = map.get(layerId)
      if (!canvas) {
        canvas = createOffscreenCanvas(dprRef.current)
        map.set(layerId, canvas)
      }
      return canvas
    }

    function compositeAllLayers(activePreview?: {
      layerId: string
      canvas: HTMLCanvasElement
    }) {
      const committedCtx = committedCanvasRef.current?.getContext('2d')
      if (!committedCtx) return

      committedCtx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE)
      const currentLayers = useDrawingStore.getState().layers

      for (const layer of currentLayers) {
        if (!layer.visible || layer.opacity <= 0) continue
        const source =
          activePreview && activePreview.layerId === layer.id
            ? activePreview.canvas
            : layerCanvasesRef.current.get(layer.id)
        if (!source) continue

        committedCtx.save()
        committedCtx.globalAlpha = layer.opacity
        committedCtx.globalCompositeOperation =
          layer.blendMode === 'multiply' ? 'multiply' : 'source-over'
        committedCtx.drawImage(source, 0, 0, CANVAS_SIZE, CANVAS_SIZE)
        committedCtx.restore()
      }
    }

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
      dprRef.current = dpr

      previewLayerCanvasRef.current = createOffscreenCanvas(dpr)

      const committed = committedCanvasRef.current
      if (committed) {
        committed.width = CANVAS_SIZE * dpr
        committed.height = CANVAS_SIZE * dpr
        committed.getContext('2d')?.scale(dpr, dpr)
      }

      const baseMap = baseCanvasesRef.current
      const layerMap = layerCanvasesRef.current
      return () => {
        disposeCanvasMap(baseMap)
        disposeCanvasMap(layerMap)
        if (previewLayerCanvasRef.current) {
          previewLayerCanvasRef.current.width = 0
          previewLayerCanvasRef.current.height = 0
          previewLayerCanvasRef.current = null
        }
      }
    }, [])

    // Fit the fixed 2048x2048 canvas into whatever viewport we're given, once.
    useLayoutEffect(() => {
      if (hasFitRef.current) return
      fitToViewport()
    }, [])

    // A new document (drawingStore.reset()) bumps resetToken. Clears all layer
    // backing stores before passive stroke redraws run.
    useLayoutEffect(() => {
      if (isFirstResetRef.current) {
        isFirstResetRef.current = false
        return
      }
      disposeCanvasMap(baseCanvasesRef.current)
      disposeCanvasMap(layerCanvasesRef.current)
      previewLayerCanvasRef.current
        ?.getContext('2d')
        ?.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE)
      committedCanvasRef.current
        ?.getContext('2d')
        ?.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE)
      hasFitRef.current = false
      fitToViewport()
    }, [resetToken])

    // Rebuild per-layer buffers and composite whenever strokes, bakes, or
    // layer properties (order, visibility, opacity, blend mode) change.
    useEffect(() => {
      const activeIds = new Set(layers.map((l) => l.id))

      if (pendingBake.length > 0) {
        for (const baked of pendingBake) {
          if (!activeIds.has(baked.layerId)) continue
          const base = ensureCanvas(baseCanvasesRef.current, baked.layerId)
          const baseCtx = base.getContext('2d')
          if (baseCtx) renderStroke(baseCtx, baked)
        }
        useDrawingStore.getState().clearPendingBake()
      }

      for (const map of [baseCanvasesRef.current, layerCanvasesRef.current]) {
        for (const [id, canvas] of map.entries()) {
          if (!activeIds.has(id)) {
            canvas.width = 0
            canvas.height = 0
            map.delete(id)
          }
        }
      }

      const strokesByLayer = new Map<string, Stroke[]>()
      for (const stroke of strokes) {
        let list = strokesByLayer.get(stroke.layerId)
        if (!list) {
          list = []
          strokesByLayer.set(stroke.layerId, list)
        }
        list.push(stroke)
      }

      for (const layer of layers) {
        const layerStrokes = strokesByLayer.get(layer.id) ?? []
        const base = baseCanvasesRef.current.get(layer.id)
        if (!base && layerStrokes.length === 0) {
          const existing = layerCanvasesRef.current.get(layer.id)
          if (existing) {
            existing.width = 0
            existing.height = 0
            layerCanvasesRef.current.delete(layer.id)
          }
          continue
        }

        const layerCanvas = ensureCanvas(layerCanvasesRef.current, layer.id)
        const ctx = layerCanvas.getContext('2d')
        if (!ctx) continue
        ctx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE)
        if (base) ctx.drawImage(base, 0, 0, CANVAS_SIZE, CANVAS_SIZE)
        for (const stroke of layerStrokes) renderStroke(ctx, stroke)
      }

      compositeAllLayers()
    }, [strokes, pendingBake, layers])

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
      const preview = previewLayerCanvasRef.current
      const previewCtx = preview?.getContext('2d')
      const stroke = currentStrokeRef.current
      if (!preview || !previewCtx || !stroke) return

      previewCtx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE)
      const layerCanvas = layerCanvasesRef.current.get(stroke.layerId)
      if (layerCanvas) {
        previewCtx.drawImage(layerCanvas, 0, 0, CANVAS_SIZE, CANVAS_SIZE)
      }
      renderStroke(previewCtx, stroke)
      compositeAllLayers({ layerId: stroke.layerId, canvas: preview })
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

      const { tool, brushConfig, eraserConfig, layers: currentLayers, activeLayerId } =
        useDrawingStore.getState()
      const activeLayer = currentLayers.find((layer) => layer.id === activeLayerId)
      if (!activeLayer || !activeLayer.visible || activeLayer.locked) return

      event.currentTarget.setPointerCapture(event.pointerId)
      activePointerIdRef.current = event.pointerId

      const brush = { ...(tool === 'brush' ? brushConfig : eraserConfig) }
      const point: StrokePoint = {
        ...screenToCanvasPoint(event.clientX, event.clientY),
        pressure: event.pressure || 0.5,
      }
      currentStrokeRef.current = {
        id: `stroke-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        layerId: activeLayer.id,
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

      const stroke = currentStrokeRef.current
      currentStrokeRef.current = null
      previewLayerCanvasRef.current
        ?.getContext('2d')
        ?.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE)

      if (stroke && stroke.points.length > 0) {
        useDrawingStore.getState().commitStroke(stroke)
      } else {
        compositeAllLayers()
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
        </div>
      </div>
    )
  },
)
