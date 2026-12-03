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
import { saveJpeg, savePng } from '@/platform/files'
import { useDrawingStore, useWorkspaceStore } from '@/state'
import {
  canvasToImageBytes,
  encodeOraFromLayerCanvases,
} from './oraCodec'
import {
  extractCutoutFromCanvas,
  renderCutoutPreview,
  renderLayerOp,
} from './renderOp'
import { renderStroke } from './renderStroke'
import styles from './CanvasSurface.module.css'

const MIN_SCALE = 0.1
const MAX_SCALE = 8

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

function createOffscreenCanvas(
  width: number,
  height: number,
  dpr: number,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * dpr))
  canvas.height = Math.max(1, Math.round(height * dpr))
  canvas.getContext('2d')?.setTransform(dpr, 0, 0, dpr, 0, 0)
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

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '')
  if (clean.length !== 6) return `rgb(35 35 35 / ${alpha})`
  const r = Number.parseInt(clean.slice(0, 2), 16)
  const g = Number.parseInt(clean.slice(2, 4), 16)
  const b = Number.parseInt(clean.slice(4, 6), 16)
  if (!Number.isFinite(r) || !Number.isFinite(g) || !Number.isFinite(b)) {
    return `rgb(35 35 35 / ${alpha})`
  }
  return `rgb(${r} ${g} ${b} / ${alpha})`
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
  exportJpeg: () => void
  serializeOra: () => Promise<Uint8Array>
  hasPendingTransform: () => boolean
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
    const lastPointerViewportRef = useRef<TouchPoint | null>(null)
    const hasFitRef = useRef(false)

    const [liveLassoPath, setLiveLassoPath] = useState<SelectionPoint[] | null>(null)

    const ops = useDrawingStore((state) => state.ops)
    const pendingBake = useDrawingStore((state) => state.pendingBake)
    const layers = useDrawingStore((state) => state.layers)
    const selection = useDrawingStore((state) => state.selection)
    const view = useDrawingStore((state) => state.view)
    const tool = useDrawingStore((state) => state.tool)
    const activeBrushId = useDrawingStore((state) => state.activeBrushId)
    const brushConfig = useDrawingStore((state) => state.brushConfig)
    const eraserConfig = useDrawingStore((state) => state.eraserConfig)
    const sizePreviewVisible = useDrawingStore((state) => state.sizePreviewVisible)
    const sizePreviewToken = useDrawingStore((state) => state.sizePreviewToken)
    const docWidth = useDrawingStore((state) => state.documentWidth)
    const docHeight = useDrawingStore((state) => state.documentHeight)
    const loadedLayerBitmaps = useDrawingStore((state) => state.loadedLayerBitmaps)
    const resetToken = useDrawingStore((state) => state.resetToken)
    const isFirstResetRef = useRef(true)
    const loadingBitmapsPromiseRef = useRef<Promise<void> | null>(null)
    const loadGenerationRef = useRef(0)

    function ensureCanvas(
      map: Map<string, HTMLCanvasElement>,
      layerId: string,
      width?: number,
      height?: number,
    ) {
      const store = useDrawingStore.getState()
      const w = width ?? store.documentWidth
      const h = height ?? store.documentHeight
      const expectedW = Math.max(1, Math.round(w * dprRef.current))
      const expectedH = Math.max(1, Math.round(h * dprRef.current))
      let canvas = map.get(layerId)
      if (!canvas || canvas.width !== expectedW || canvas.height !== expectedH) {
        if (canvas) {
          canvas.width = 0
          canvas.height = 0
        }
        canvas = createOffscreenCanvas(w, h, dprRef.current)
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

      const state = useDrawingStore.getState()
      const w = state.documentWidth
      const h = state.documentHeight

      committedCtx.clearRect(0, 0, w, h)

      for (const layer of state.layers) {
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
        committedCtx.drawImage(source, 0, 0, w, h)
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

      const { documentWidth: w, documentHeight: h } = useDrawingStore.getState()
      const cutout = ensureFloatingCutout(sel)
      previewCtx.clearRect(0, 0, w, h)
      const layerCanvas = layerCanvasesRef.current.get(sel.layerId)
      if (layerCanvas) {
        previewCtx.drawImage(layerCanvas, 0, 0, w, h)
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

    function rebuildLayerBuffersAndComposite() {
      const state = useDrawingStore.getState()
      const currentLayers = state.layers
      const currentOps = state.ops
      const currentPendingBake = state.pendingBake
      const w = state.documentWidth
      const h = state.documentHeight

      const activeIds = new Set(currentLayers.map((l) => l.id))

      if (currentPendingBake.length > 0) {
        for (const baked of currentPendingBake) {
          const targetLayerIds =
            baked.kind === 'separate-layer'
              ? [baked.sourceLayerId, baked.targetLayerId]
              : [baked.layerId]
          for (const lid of targetLayerIds) {
            if (!activeIds.has(lid)) continue
            const base = ensureCanvas(baseCanvasesRef.current, lid, w, h)
            const baseCtx = base.getContext('2d')
            if (baseCtx) renderLayerOp(baseCtx, baked, lid, stampCacheRef.current)
          }
        }
        state.clearPendingBake()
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

      for (const op of currentOps) {
        if (op.kind === 'separate-layer') {
          pushOp(op.sourceLayerId, op)
          if (op.targetLayerId !== op.sourceLayerId) {
            pushOp(op.targetLayerId, op)
          }
        } else {
          pushOp(op.layerId, op)
        }
      }

      for (const layer of currentLayers) {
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

        const layerCanvas = ensureCanvas(layerCanvasesRef.current, layer.id, w, h)
        const ctx = layerCanvas.getContext('2d')
        if (!ctx) continue
        ctx.clearRect(0, 0, w, h)
        if (base) ctx.drawImage(base, 0, 0, w, h)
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

      const { documentWidth: w, documentHeight: h } = useDrawingStore.getState()
      const fitScale = clamp(
        Math.min((rect.width * 0.95) / w, (rect.height * 0.95) / h),
        MIN_SCALE,
        MAX_SCALE,
      )
      useDrawingStore.getState().setView({
        x: (rect.width - w * fitScale) / 2,
        y: (rect.height - h * fitScale) / 2,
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

      const { documentWidth: w, documentHeight: h } = useDrawingStore.getState()
      useDrawingStore.getState().setView({
        x: (rect.width - w) / 2,
        y: (rect.height - h) / 2,
        scale: 1,
      })
    }

    useLayoutEffect(() => {
      const dpr = window.devicePixelRatio || 1
      dprRef.current = dpr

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
      const dpr = window.devicePixelRatio || 1
      dprRef.current = dpr
      const targetW = Math.max(1, Math.round(docWidth * dpr))
      const targetH = Math.max(1, Math.round(docHeight * dpr))

      const preview = previewLayerCanvasRef.current
      if (!preview || preview.width !== targetW || preview.height !== targetH) {
        if (preview) {
          preview.width = 0
          preview.height = 0
        }
        previewLayerCanvasRef.current = createOffscreenCanvas(docWidth, docHeight, dpr)
      }

      const committed = committedCanvasRef.current
      if (committed) {
        committed.width = targetW
        committed.height = targetH
        committed.getContext('2d')?.setTransform(dpr, 0, 0, dpr, 0, 0)
      }
    }, [docWidth, docHeight])

    useLayoutEffect(() => {
      if (hasFitRef.current) return
      fitToViewport()
    }, [])

    useLayoutEffect(() => {
      if (isFirstResetRef.current) {
        isFirstResetRef.current = false
        return
      }
      loadGenerationRef.current += 1
      disposeCanvasMap(baseCanvasesRef.current)
      disposeCanvasMap(layerCanvasesRef.current)
      disposeCanvasMap(stampCacheRef.current)
      floatingCutoutRef.current = null
      const { documentWidth: w, documentHeight: h } = useDrawingStore.getState()
      previewLayerCanvasRef.current?.getContext('2d')?.clearRect(0, 0, w, h)
      committedCanvasRef.current?.getContext('2d')?.clearRect(0, 0, w, h)
      hasFitRef.current = false
      fitToViewport()
    }, [resetToken])

    // Rebuild per-layer buffers from operations and composite all visible layers.
    useEffect(() => {
      if (currentStrokeRef.current) {
        currentStrokeRef.current = null
        activePointerIdRef.current = null
        const { documentWidth: w, documentHeight: h } = useDrawingStore.getState()
        previewLayerCanvasRef.current?.getContext('2d')?.clearRect(0, 0, w, h)
      }
      rebuildLayerBuffersAndComposite()
    }, [ops, pendingBake, layers, docWidth, docHeight])

    // Hydrate loaded bitmap layers (from `.ora` or image import) into base canvases.
    useEffect(() => {
      if (loadedLayerBitmaps.length === 0) return

      const generation = ++loadGenerationRef.current
      const w = docWidth
      const h = docHeight
      const bitmaps = loadedLayerBitmaps

      const promise = (async () => {
        for (const item of bitmaps) {
          if (loadGenerationRef.current !== generation) return
          const copy = new Uint8Array(item.pngBytes.byteLength)
          copy.set(item.pngBytes)
          const blob = new Blob([copy], { type: 'image/png' })
          const bitmap = await createImageBitmap(blob)
          try {
            if (loadGenerationRef.current !== generation) return
            const base = ensureCanvas(baseCanvasesRef.current, item.layerId, w, h)
            const baseCtx = base.getContext('2d')
            if (baseCtx) {
              baseCtx.drawImage(bitmap, item.offsetX, item.offsetY)
            }
          } finally {
            bitmap.close()
          }
        }
        if (loadGenerationRef.current !== generation) return
        rebuildLayerBuffersAndComposite()
        useDrawingStore.getState().clearLoadedLayerBitmaps()
      })()

      loadingBitmapsPromiseRef.current = promise.finally(() => {
        if (loadingBitmapsPromiseRef.current === promise) {
          loadingBitmapsPromiseRef.current = null
        }
      })
    }, [loadedLayerBitmaps, docWidth, docHeight, resetToken])

    // Auto-hide keyboard/arrow-triggered brush size preview after a short pause.
    useEffect(() => {
      if (sizePreviewToken === 0) return
      const timer = window.setTimeout(() => {
        useDrawingStore.getState().setSizePreviewVisible(false)
      }, 900)
      return () => window.clearTimeout(timer)
    }, [sizePreviewToken])

    // Keep live preview synced when selection transform changes (e.g. Çevir) or reverts.
    useEffect(() => {
      if (!selection || isIdentityTransform(selection.transform)) {
        floatingCutoutRef.current = null
        const { documentWidth: w, documentHeight: h } = useDrawingStore.getState()
        previewLayerCanvasRef.current?.getContext('2d')?.clearRect(0, 0, w, h)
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

      const { documentWidth: w, documentHeight: h } = useDrawingStore.getState()
      previewCtx.clearRect(0, 0, w, h)
      const layerCanvas = layerCanvasesRef.current.get(stroke.layerId)
      if (layerCanvas) {
        previewCtx.drawImage(layerCanvas, 0, 0, w, h)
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

      lastPointerViewportRef.current = getViewportPoint(event.clientX, event.clientY)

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
      const { documentWidth: w, documentHeight: h } = useDrawingStore.getState()
      previewLayerCanvasRef.current?.getContext('2d')?.clearRect(0, 0, w, h)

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

          const pasteCenterX = clamp(
            clip.originX + 24,
            clip.width / 2,
            store.documentWidth - clip.width / 2,
          )
          const pasteCenterY = clamp(
            clip.originY + 24,
            clip.height / 2,
            store.documentHeight - clip.height / 2,
          )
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
          const { documentWidth: w, documentHeight: h, documentName } =
            useDrawingStore.getState()
          void canvasToImageBytes(committed, w, h, 'image/png', '#ffffff').then(
            (bytes) => savePng(bytes, `${documentName}.png`),
          )
        },
        exportJpeg: () => {
          const committed = committedCanvasRef.current
          if (!committed) return
          const { documentWidth: w, documentHeight: h, documentName } =
            useDrawingStore.getState()
          void canvasToImageBytes(committed, w, h, 'image/jpeg', '#ffffff', 0.92).then(
            (bytes) => saveJpeg(bytes, `${documentName}.jpg`),
          )
        },
        serializeOra: async () => {
          if (loadingBitmapsPromiseRef.current) {
            await loadingBitmapsPromiseRef.current
          }
          const committed = committedCanvasRef.current
          if (!committed) {
            throw new Error('Tuval henüz hazır değil.')
          }
          rebuildLayerBuffersAndComposite()
          const state = useDrawingStore.getState()
          return encodeOraFromLayerCanvases({
            width: state.documentWidth,
            height: state.documentHeight,
            dpi: state.documentDpi,
            layers: state.layers,
            layerCanvases: layerCanvasesRef.current,
            compositeCanvas: committed,
            activeLayerId: state.activeLayerId,
            activeBrushId: state.activeBrushId,
          })
        },
        hasPendingTransform: () => {
          const sel = useDrawingStore.getState().selection
          return Boolean(sel && !isIdentityTransform(sel.transform))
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

    const sizePreview =
      sizePreviewVisible && tool !== 'select'
        ? (() => {
            const activeConfig = tool === 'brush' ? brushConfig : eraserConfig
            const diameter = Math.max(2, activeConfig.size * view.scale)
            const pointerPos = lastPointerViewportRef.current
            const isPixelBrush = tool === 'brush' && activeBrushId === 'pixel'
            const background =
              tool === 'brush'
                ? activeConfig.softness > 0.05 && !isPixelBrush
                  ? `radial-gradient(circle, ${hexToRgba(activeConfig.color, Math.max(0.18, activeConfig.opacity * 0.42))} ${Math.round((1 - activeConfig.softness) * 55)}%, ${hexToRgba(activeConfig.color, 0)} 100%)`
                  : hexToRgba(activeConfig.color, Math.max(0.14, activeConfig.opacity * 0.25))
                : undefined

            return {
              size: activeConfig.size,
              diameter,
              isEraser: tool === 'eraser',
              isPixel: isPixelBrush,
              background,
              left: pointerPos ? `${pointerPos.x}px` : '50%',
              top: pointerPos ? `${pointerPos.y}px` : '50%',
            }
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
        onPointerLeave={() => {
          lastPointerViewportRef.current = null
        }}
      >
        <div
          className={styles.stage}
          style={{
            width: `${docWidth}px`,
            height: `${docHeight}px`,
            transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
          }}
        >
          <canvas ref={committedCanvasRef} className={styles.canvas} />

          {(liveLassoPath || selectionSvg) && (
            <svg
              className={styles.selectionOverlay}
              viewBox={`0 0 ${docWidth} ${docHeight}`}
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

        {sizePreview && (
          <div
            className={styles.sizePreviewAnchor}
            style={{ left: sizePreview.left, top: sizePreview.top }}
            aria-hidden="true"
            data-testid="brush-size-preview"
          >
            <div
              className={[
                styles.sizePreviewShape,
                sizePreview.isPixel ? styles.sizePreviewPixel : '',
                sizePreview.isEraser ? styles.sizePreviewEraser : '',
              ]
                .filter(Boolean)
                .join(' ')}
              style={{
                width: `${sizePreview.diameter}px`,
                height: `${sizePreview.diameter}px`,
                background: sizePreview.background,
              }}
            />
            <span className={styles.sizePreviewLabel}>{sizePreview.size} px</span>
          </div>
        )}
      </div>
    )
  },
)
