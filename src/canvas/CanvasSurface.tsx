import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import {
  DEFAULT_SELECTION_TRANSFORM,
  computePolygonBounds,
  createRectPolygon,
  isIdentityTransform,
  pointInSelectionBounds,
  simplifyPolygon,
  type CanvasOp,
  type CutoutPayload,
  type SelectionMode,
  type SelectionPoint,
  type SelectionState,
  type Stroke,
  type StrokePoint,
  type ViewTransform,
} from '@/domain'
import { savePng } from '@/platform/files'
import { useDrawingStore, useWorkspaceStore } from '@/state'
import {
  extractCutoutFromCanvas,
  renderCutoutPreview,
  renderLayerOp,
} from './renderOp'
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

function makeOpId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
}

type TouchPoint = { x: number; y: number }
type TouchGesture = { midpoint: TouchPoint; distance: number }
type TransformDragState = {
  pointerId: number
  mode: Exclude<SelectionMode, 'idle'>
  startCanvas: SelectionPoint
  center: SelectionPoint
  startTx: number
  startTy: number
  startScaleX: number
  startScaleY: number
  startDist: number
  startRotation: number
  startAngle: number
}

export type CanvasSurfaceHandle = {
  exportPng: () => void
  zoomIn: () => void
  zoomOut: () => void
  resetZoom: () => void
  fitToViewport: () => void
  startSelectionMode: (mode: SelectionMode) => void
  flipSelection: () => void
  applySelectionTransform: () => void
  cancelSelection: () => void
  deleteSelection: () => void
  copySelection: () => void
  cutSelection: () => void
  pasteClipboard: () => void
  separateSelectionToNewLayer: () => void
  copySelectionToNewLayer: () => void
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
    const stampCacheRef = useRef<Map<string, HTMLCanvasElement>>(new Map())
    const dprRef = useRef(1)

    const currentStrokeRef = useRef<Stroke | null>(null)
    const activeLassoPointsRef = useRef<SelectionPoint[] | null>(null)
    const floatingCutoutRef = useRef<CutoutPayload | null>(null)
    const transformDragRef = useRef<TransformDragState | null>(null)
    const activePointerIdRef = useRef<number | null>(null)
    const panPointerIdRef = useRef<number | null>(null)
    const panLastPointRef = useRef<TouchPoint | null>(null)
    const spacePressedRef = useRef(false)
    const touchPointsRef = useRef<Map<number, TouchPoint>>(new Map())
    const gestureRef = useRef<TouchGesture | null>(null)
    const hasFitRef = useRef(false)

    const [liveLassoPath, setLiveLassoPath] = useState<SelectionPoint[] | null>(null)

    const ops = useDrawingStore((state) => state.ops)
    const pendingBake = useDrawingStore((state) => state.pendingBake)
    const layers = useDrawingStore((state) => state.layers)
    const selection = useDrawingStore((state) => state.selection)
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

    function ensureFloatingCutout(sel: SelectionState): CutoutPayload {
      if (floatingCutoutRef.current) return floatingCutoutRef.current
      const layerCanvas = layerCanvasesRef.current.get(sel.layerId)
      const cutout = extractCutoutFromCanvas(
        layerCanvas,
        dprRef.current,
        sel.polygon,
        sel.bounds,
      )
      floatingCutoutRef.current = cutout
      return cutout
    }

    function renderFloatingSelectionPreview(sel: SelectionState) {
      const preview = previewLayerCanvasRef.current
      const previewCtx = preview?.getContext('2d')
      if (!preview || !previewCtx) return

      const cutout = ensureFloatingCutout(sel)
      previewCtx.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE)
      const layerCanvas = layerCanvasesRef.current.get(sel.layerId)
      if (layerCanvas) {
        previewCtx.drawImage(layerCanvas, 0, 0, CANVAS_SIZE, CANVAS_SIZE)
      }
      renderCutoutPreview(
        previewCtx,
        stampCacheRef.current,
        sel.polygon,
        cutout,
        sel.transform,
      )
      compositeAllLayers({ layerId: sel.layerId, canvas: preview })
    }

    function commitPendingSelectionTransform(): boolean {
      const sel = useDrawingStore.getState().selection
      if (!sel || isIdentityTransform(sel.transform)) {
        floatingCutoutRef.current = null
        return false
      }
      const cutout = ensureFloatingCutout(sel)
      useDrawingStore.getState().commitOp({
        kind: 'transform-selection',
        id: makeOpId('transform'),
        layerId: sel.layerId,
        clearPolygon: sel.polygon,
        cutoutId: cutout.cutoutId,
        width: cutout.width,
        height: cutout.height,
        pixels: cutout.pixels,
        originX: cutout.originX,
        originY: cutout.originY,
        transform: { ...sel.transform },
      })
      floatingCutoutRef.current = null
      useDrawingStore.getState().clearSelection()
      return true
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
      const stampMap = stampCacheRef.current
      return () => {
        disposeCanvasMap(baseMap)
        disposeCanvasMap(layerMap)
        disposeCanvasMap(stampMap)
        if (previewLayerCanvasRef.current) {
          previewLayerCanvasRef.current.width = 0
          previewLayerCanvasRef.current.height = 0
          previewLayerCanvasRef.current = null
        }
      }
    }, [])

    useLayoutEffect(() => {
      if (hasFitRef.current) return
      fitToViewport()
    }, [])

    useLayoutEffect(() => {
      if (isFirstResetRef.current) {
        isFirstResetRef.current = false
        return
      }
      disposeCanvasMap(baseCanvasesRef.current)
      disposeCanvasMap(layerCanvasesRef.current)
      disposeCanvasMap(stampCacheRef.current)
      floatingCutoutRef.current = null
      previewLayerCanvasRef.current
        ?.getContext('2d')
        ?.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE)
      committedCanvasRef.current
        ?.getContext('2d')
        ?.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE)
      hasFitRef.current = false
      fitToViewport()
    }, [resetToken])

    // Rebuild per-layer buffers from operations and composite all visible layers.
    useEffect(() => {
      if (currentStrokeRef.current) {
        currentStrokeRef.current = null
        activePointerIdRef.current = null
        previewLayerCanvasRef.current
          ?.getContext('2d')
          ?.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE)
      }
      const activeIds = new Set(layers.map((l) => l.id))

      if (pendingBake.length > 0) {
        for (const baked of pendingBake) {
          const targetLayerIds =
            baked.kind === 'separate-layer'
              ? [baked.sourceLayerId, baked.targetLayerId]
              : [baked.layerId]
          for (const lid of targetLayerIds) {
            if (!activeIds.has(lid)) continue
            const base = ensureCanvas(baseCanvasesRef.current, lid)
            const baseCtx = base.getContext('2d')
            if (baseCtx) renderLayerOp(baseCtx, baked, lid, stampCacheRef.current)
          }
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

      const opsByLayer = new Map<string, CanvasOp[]>()
      function pushOp(lid: string, op: CanvasOp) {
        if (!activeIds.has(lid)) return
        let list = opsByLayer.get(lid)
        if (!list) {
          list = []
          opsByLayer.set(lid, list)
        }
        list.push(op)
      }

      for (const op of ops) {
        if (op.kind === 'separate-layer') {
          pushOp(op.sourceLayerId, op)
          if (op.targetLayerId !== op.sourceLayerId) {
            pushOp(op.targetLayerId, op)
          }
        } else {
          pushOp(op.layerId, op)
        }
      }

      for (const layer of layers) {
        const layerOps = opsByLayer.get(layer.id) ?? []
        const base = baseCanvasesRef.current.get(layer.id)
        if (!base && layerOps.length === 0) {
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
        for (const op of layerOps) {
          renderLayerOp(ctx, op, layer.id, stampCacheRef.current)
        }
      }

      const currentSel = useDrawingStore.getState().selection
      if (currentSel && !isIdentityTransform(currentSel.transform)) {
        renderFloatingSelectionPreview(currentSel)
      } else {
        compositeAllLayers()
      }
    }, [ops, pendingBake, layers])

    // Keep live preview synced when selection transform changes (e.g. Çevir) or reverts.
    useEffect(() => {
      if (!selection || isIdentityTransform(selection.transform)) {
        floatingCutoutRef.current = null
        previewLayerCanvasRef.current
          ?.getContext('2d')
          ?.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE)
        compositeAllLayers()
        return
      }
      renderFloatingSelectionPreview(selection)
    }, [selection])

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
      if (
        document.activeElement instanceof HTMLElement &&
        document.activeElement !== viewportRef.current
      ) {
        document.activeElement.blur()
      }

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
        transformDragRef.current === null &&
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
      if (
        activePointerIdRef.current !== null ||
        panPointerIdRef.current !== null ||
        transformDragRef.current !== null
      ) {
        return
      }

      const store = useDrawingStore.getState()
      const activeLayer = store.layers.find((layer) => layer.id === store.activeLayerId)
      if (!activeLayer || !activeLayer.visible || activeLayer.locked) return

      const canvasPt = screenToCanvasPoint(event.clientX, event.clientY)
      const activeSel = store.selection

      // Transform interaction if an active selection is in transform mode or clicked inside bounds.
      if (activeSel) {
        const shouldTransform =
          activeSel.mode !== 'idle' ||
          (store.tool === 'select' &&
            pointInSelectionBounds(
              canvasPt.x,
              canvasPt.y,
              activeSel.bounds,
              activeSel.transform,
            ))

        if (shouldTransform) {
          const mode: Exclude<SelectionMode, 'idle'> =
            activeSel.mode === 'idle' ? 'move' : activeSel.mode
          if (activeSel.mode === 'idle') {
            store.setSelectionMode('move')
          }
          ensureFloatingCutout(activeSel)
          const center = {
            x: activeSel.bounds.x + activeSel.bounds.width / 2 + activeSel.transform.tx,
            y: activeSel.bounds.y + activeSel.bounds.height / 2 + activeSel.transform.ty,
          }
          const dx = canvasPt.x - center.x
          const dy = canvasPt.y - center.y
          event.currentTarget.setPointerCapture(event.pointerId)
          transformDragRef.current = {
            pointerId: event.pointerId,
            mode,
            startCanvas: canvasPt,
            center,
            startTx: activeSel.transform.tx,
            startTy: activeSel.transform.ty,
            startScaleX: activeSel.transform.scaleX,
            startScaleY: activeSel.transform.scaleY,
            startDist: Math.max(12, Math.hypot(dx, dy)),
            startRotation: activeSel.transform.rotation,
            startAngle: Math.atan2(dy, dx),
          }
          return
        }
      }

      if (store.tool === 'select') {
        if (activeSel) {
          commitPendingSelectionTransform()
          store.clearSelection()
        }
        event.currentTarget.setPointerCapture(event.pointerId)
        activePointerIdRef.current = event.pointerId
        activeLassoPointsRef.current = [canvasPt]
        setLiveLassoPath([canvasPt])
        return
      }

      // Drawing with brush or eraser commits any pending selection transform first.
      if (activeSel) {
        commitPendingSelectionTransform()
        store.clearSelection()
      }

      event.currentTarget.setPointerCapture(event.pointerId)
      activePointerIdRef.current = event.pointerId

      const brush = { ...(store.tool === 'brush' ? store.brushConfig : store.eraserConfig) }
      const point: StrokePoint = {
        ...canvasPt,
        pressure: event.pressure || 0.5,
      }
      currentStrokeRef.current = {
        id: makeOpId('stroke'),
        layerId: activeLayer.id,
        tool: store.tool,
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

      if (transformDragRef.current?.pointerId === event.pointerId) {
        const drag = transformDragRef.current
        const pt = screenToCanvasPoint(event.clientX, event.clientY)
        const store = useDrawingStore.getState()
        if (!store.selection) return

        if (drag.mode === 'move') {
          store.updateSelectionTransform({
            tx: drag.startTx + (pt.x - drag.startCanvas.x),
            ty: drag.startTy + (pt.y - drag.startCanvas.y),
          })
        } else if (drag.mode === 'scale') {
          const dist = Math.max(4, Math.hypot(pt.x - drag.center.x, pt.y - drag.center.y))
          const ratio = clamp(dist / drag.startDist, 0.1, 5)
          store.updateSelectionTransform({
            scaleX: drag.startScaleX * ratio,
            scaleY: drag.startScaleY * ratio,
          })
        } else if (drag.mode === 'rotate') {
          const angle = Math.atan2(pt.y - drag.center.y, pt.x - drag.center.x)
          store.updateSelectionTransform({
            rotation: drag.startRotation + (angle - drag.startAngle),
          })
        }
        return
      }

      if (activePointerIdRef.current !== event.pointerId) return

      if (activeLassoPointsRef.current) {
        const pt = screenToCanvasPoint(event.clientX, event.clientY)
        const list = activeLassoPointsRef.current
        const last = list[list.length - 1]
        if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) >= 2) {
          list.push(pt)
          setLiveLassoPath([...list])
        }
        return
      }

      if (!currentStrokeRef.current) return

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

      if (transformDragRef.current?.pointerId === event.pointerId) {
        transformDragRef.current = null
        return
      }

      if (activePointerIdRef.current !== event.pointerId) return
      activePointerIdRef.current = null

      if (activeLassoPointsRef.current) {
        const raw = activeLassoPointsRef.current
        activeLassoPointsRef.current = null
        setLiveLassoPath(null)

        const polygon = simplifyPolygon(raw, 3)
        const bounds = computePolygonBounds(polygon)
        if (bounds) {
          const store = useDrawingStore.getState()
          const activeLayer = store.layers.find((l) => l.id === store.activeLayerId)
          if (activeLayer && activeLayer.visible && !activeLayer.locked) {
            floatingCutoutRef.current = null
            store.setSelection({
              polygon,
              bounds,
              layerId: activeLayer.id,
              mode: 'idle',
              transform: { ...DEFAULT_SELECTION_TRANSFORM },
            })
            useWorkspaceStore.getState().setPanelMode('selection', 'normal')
          }
        }
        return
      }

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
        startSelectionMode: (mode) => {
          const store = useDrawingStore.getState()
          if (!store.selection) return
          ensureFloatingCutout(store.selection)
          store.setSelectionMode(mode)
        },
        flipSelection: () => {
          const store = useDrawingStore.getState()
          if (!store.selection) return
          ensureFloatingCutout(store.selection)
          store.flipSelectionHorizontal()
        },
        applySelectionTransform: () => {
          commitPendingSelectionTransform()
          useDrawingStore.getState().clearSelection()
        },
        cancelSelection: () => {
          floatingCutoutRef.current = null
          useDrawingStore.getState().clearSelection()
        },
        deleteSelection: () => {
          const store = useDrawingStore.getState()
          const sel = store.selection
          if (!sel) return
          floatingCutoutRef.current = null
          store.commitOp({
            kind: 'clear-polygon',
            id: makeOpId('clear'),
            layerId: sel.layerId,
            polygon: sel.polygon,
          })
          store.clearSelection()
        },
        copySelection: () => {
          const store = useDrawingStore.getState()
          const sel = store.selection
          if (!sel) return
          const cutout = ensureFloatingCutout(sel)
          store.setClipboard({
            cutoutId: makeOpId('clip'),
            width: cutout.width,
            height: cutout.height,
            pixels: new Uint8ClampedArray(cutout.pixels),
            originX: cutout.originX + sel.transform.tx,
            originY: cutout.originY + sel.transform.ty,
          })
        },
        cutSelection: () => {
          const store = useDrawingStore.getState()
          const sel = store.selection
          if (!sel) return
          const cutout = ensureFloatingCutout(sel)
          store.setClipboard({
            cutoutId: makeOpId('clip'),
            width: cutout.width,
            height: cutout.height,
            pixels: new Uint8ClampedArray(cutout.pixels),
            originX: cutout.originX + sel.transform.tx,
            originY: cutout.originY + sel.transform.ty,
          })
          floatingCutoutRef.current = null
          store.commitOp({
            kind: 'clear-polygon',
            id: makeOpId('clear'),
            layerId: sel.layerId,
            polygon: sel.polygon,
          })
          store.clearSelection()
        },
        pasteClipboard: () => {
          const store = useDrawingStore.getState()
          const clip = store.clipboard
          if (!clip) return
          const activeLayer = store.layers.find((l) => l.id === store.activeLayerId)
          if (!activeLayer || !activeLayer.visible || activeLayer.locked) return

          if (store.selection) {
            commitPendingSelectionTransform()
            store.clearSelection()
          }
          floatingCutoutRef.current = null

          const pasteCenterX = clamp(clip.originX + 24, clip.width / 2, CANVAS_SIZE - clip.width / 2)
          const pasteCenterY = clamp(clip.originY + 24, clip.height / 2, CANVAS_SIZE - clip.height / 2)
          const cutoutId = makeOpId('paste-cutout')
          const pixels = new Uint8ClampedArray(clip.pixels)

          store.commitOp({
            kind: 'stamp-cutout',
            id: makeOpId('paste'),
            layerId: activeLayer.id,
            cutoutId,
            width: clip.width,
            height: clip.height,
            pixels,
            x: pasteCenterX,
            y: pasteCenterY,
            transform: { ...DEFAULT_SELECTION_TRANSFORM },
          })

          const bounds = {
            x: pasteCenterX - clip.width / 2,
            y: pasteCenterY - clip.height / 2,
            width: clip.width,
            height: clip.height,
          }
          store.setSelection({
            polygon: createRectPolygon(bounds),
            bounds,
            layerId: activeLayer.id,
            mode: 'move',
            transform: { ...DEFAULT_SELECTION_TRANSFORM },
          })
          useWorkspaceStore.getState().setPanelMode('selection', 'normal')
        },
        separateSelectionToNewLayer: () => {
          const store = useDrawingStore.getState()
          const sel = store.selection
          if (!sel) return
          const cutout = ensureFloatingCutout(sel)
          const targetLayerId = store.addLayer()
          floatingCutoutRef.current = null
          store.commitOp({
            kind: 'separate-layer',
            id: makeOpId('separate'),
            sourceLayerId: sel.layerId,
            targetLayerId,
            clearPolygon: sel.polygon,
            cutoutId: cutout.cutoutId,
            width: cutout.width,
            height: cutout.height,
            pixels: cutout.pixels,
            x: cutout.originX,
            y: cutout.originY,
            transform: { ...sel.transform },
          })
          store.clearSelection()
        },
        copySelectionToNewLayer: () => {
          const store = useDrawingStore.getState()
          const sel = store.selection
          if (!sel) return
          const cutout = ensureFloatingCutout(sel)
          const targetLayerId = store.addLayer()
          floatingCutoutRef.current = null
          store.commitOp({
            kind: 'stamp-cutout',
            id: makeOpId('newlayer'),
            layerId: targetLayerId,
            cutoutId: makeOpId('cutout'),
            width: cutout.width,
            height: cutout.height,
            pixels: new Uint8ClampedArray(cutout.pixels),
            x: cutout.originX,
            y: cutout.originY,
            transform: { ...sel.transform },
          })
          store.clearSelection()
        },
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

    const livePointsAttr = liveLassoPath
      ? liveLassoPath.map((p) => `${p.x},${p.y}`).join(' ')
      : ''

    const selectionSvg = selection
      ? (() => {
          const cx = selection.bounds.x + selection.bounds.width / 2
          const cy = selection.bounds.y + selection.bounds.height / 2
          const { tx, ty, rotation, scaleX, scaleY } = selection.transform
          const deg = (rotation * 180) / Math.PI
          const transformAttr = `translate(${cx + tx} ${cy + ty}) rotate(${deg}) scale(${scaleX} ${scaleY}) translate(${-cx} ${-cy})`
          const ptsAttr = selection.polygon.map((p) => `${p.x},${p.y}`).join(' ')
          const showBox =
            selection.mode !== 'idle' || !isIdentityTransform(selection.transform)
          return { transformAttr, ptsAttr, showBox, bounds: selection.bounds }
        })()
      : null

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

          {(liveLassoPath || selectionSvg) && (
            <svg
              className={styles.selectionOverlay}
              viewBox={`0 0 ${CANVAS_SIZE} ${CANVAS_SIZE}`}
              aria-hidden="true"
            >
              {liveLassoPath && (
                <>
                  <polyline points={livePointsAttr} className={styles.lassoBase} />
                  <polyline points={livePointsAttr} className={styles.lassoDash} />
                </>
              )}

              {selectionSvg && (
                <g transform={selectionSvg.transformAttr}>
                  <polygon points={selectionSvg.ptsAttr} className={styles.lassoBase} />
                  <polygon points={selectionSvg.ptsAttr} className={styles.lassoDash} />
                  {selectionSvg.showBox && (
                    <rect
                      x={selectionSvg.bounds.x}
                      y={selectionSvg.bounds.y}
                      width={selectionSvg.bounds.width}
                      height={selectionSvg.bounds.height}
                      className={styles.transformBox}
                    />
                  )}
                </g>
              )}
            </svg>
          )}
        </div>
      </div>
    )
  },
)
