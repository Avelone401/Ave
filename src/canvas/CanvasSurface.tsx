import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'
import {
  MAX_CANVAS_DIMENSION,
  DEFAULT_SELECTION_TRANSFORM,
  buildFillPatchFromMask,
  buildMaskOutlinePath,
  combineSelectionMasks,
  compositeEffectWithSelection,
  computeBrushDiameter,
  computeHandleResizeTransform,
  computeMoveTransform,
  computePolygonBounds,
  computeRegionMask,
  computeRequiredLayerRect,
  computeRotateTransform,
  computeTransformBoxGeometry,
  createRectPolygon,
  defringeRgbaEdges,
  detectSceneObjects,
  extractDocumentNameFromPath,
  findEffectById,
  findOpaqueBounds,
  getDefaultEffectParams,
  getTransformCursor,
  hitTestTransformBox,
  hsvToHex,
  invertSelectionMask,
  isAiUpscaleAlgorithm,
  isIdentityTransform,
  morphSelectionMask,
  pointInSelectionBounds,
  refineSelectionMask,
  removeBackgroundBorderSeeds,
  runLocalEffect,
  selectMainSubject,
  selectObjectAtPoint,
  selectObjectInBox,
  simplifyPolygon,
  traceRgbaToSvg,
  unionLayerRects,
  upscaleRgba,
  type BrushKind,
  type CanvasOp,
  type CutoutPayload,
  type LayerRect,
  type LoadedLayerBitmap,
  type ResizeHandleId,
  type SelectionBounds,
  type SelectionCombineMode,
  type SelectionMask,
  type SelectionMode,
  type SelectionPoint,
  type SelectionState,
  type SelectionTransform,
  type Stroke,
  type StrokePoint,
  type UpscaleAlgorithm,
  type UpscaleFactor,
  type ViewTransform,
} from '@/domain'
import { clearAutosaveDraft, saveJpeg, savePng, saveSvg } from '@/platform/files'
import { useDrawingStore, useWorkspaceStore } from '@/state'
import {
  canvasToImageBytes,
  decodeImageBytesToRgbaFit,
  decodeOraBytes,
  encodeOraFromLayerCanvases,
  rgbaToPngBytes,
} from './oraCodec'
import {
  extractCutoutFromCanvas,
  renderCutoutPreview,
  renderLayerOp,
  renderStrokeWithAlphaLock,
  type LayerCanvasBuffer,
} from './renderOp'
import { upscaleRgbaAi } from './aiUpscaler'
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

function disposeLayerBufferMap(map: Map<string, LayerCanvasBuffer>) {
  for (const buf of map.values()) {
    buf.canvas.width = 0
    buf.canvas.height = 0
  }
  map.clear()
}

function createLayerBuffer(rect: LayerRect, dpr: number): LayerCanvasBuffer {
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(rect.width * dpr))
  canvas.height = Math.max(1, Math.round(rect.height * dpr))
  canvas.getContext('2d')?.setTransform(dpr, 0, 0, dpr, -rect.x * dpr, -rect.y * dpr)
  return {
    x: rect.x,
    y: rect.y,
    width: rect.width,
    height: rect.height,
    canvas,
  }
}

function makeOpId(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
}

function guessImageMime(fileName: string): string {
  const lower = fileName.toLowerCase()
  if (lower.endsWith('.png')) return 'image/png'
  if (lower.endsWith('.webp')) return 'image/webp'
  if (lower.endsWith('.bmp')) return 'image/bmp'
  return 'image/jpeg'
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
type TransformDragState =
  | {
      kind: 'move'
      pointerId: number
      startCanvas: SelectionPoint
      startTransform: SelectionTransform
    }
  | {
      kind: 'handle'
      pointerId: number
      handle: ResizeHandleId
      startTransform: SelectionTransform
    }
  | {
      kind: 'rotate'
      pointerId: number
      center: SelectionPoint
      startAngle: number
      startTransform: SelectionTransform
    }

export type CapturedEffectTarget = {
  layerId: string
  layerName: string
  locked: boolean
  width: number
  height: number
  pixels: Uint8ClampedArray
  selectionMask: SelectionMask | null
}

export type CapturedUpscaleTarget = {
  layerId: string
  layerName: string
  layerCount: number
  locked: boolean
  width: number
  height: number
  pixels: Uint8ClampedArray
}

export type UpscaleApplyOptions = {
  scope: 'document' | 'layer'
  factor: UpscaleFactor
  algorithm: UpscaleAlgorithm
  sharpen: number
  denoise?: number
  onProgress?: (pct: number) => void
  signal?: AbortSignal
}

export type CanvasSurfaceHandle = {
  exportPng: () => void
  exportJpeg: () => void
  exportSvg: (scope: 'document' | 'layer') => void
  importImageFile: (name: string, bytes: Uint8Array) => Promise<void>
  serializeOra: () => Promise<Uint8Array>
  hasPendingTransform: () => boolean
  zoomIn: () => void
  zoomOut: () => void
  resetZoom: () => void
  fitToViewport: () => void
  startSelectionMode: (mode: SelectionMode) => void
  updateSelectionTransform: (patch: Partial<SelectionTransform>) => void
  resetSelectionTransform: () => void
  nudgeSelection: (dx: number, dy: number) => void
  flipSelection: () => void
  invertSelection: () => void
  expandSelection: () => void
  contractSelection: () => void
  applySelectionTransform: () => void
  cancelSelection: () => void
  deleteSelection: () => void
  copySelection: () => void
  cutSelection: () => void
  pasteClipboard: () => void
  separateSelectionToNewLayer: () => void
  copySelectionToNewLayer: () => void
  mergeActiveLayerDown: () => void
  defringeActiveLayer: (radius?: number) => void
  removeBackgroundActiveLayer: () => void
  selectSubject: () => void
  scanSceneObjects: () => number
  refineSelection: () => void
  captureThumbnailDataUrl: (maxSize?: number) => string | null
  captureEffectTarget: (layerId?: string) => CapturedEffectTarget | null
  setEffectPreview: (
    preview: {
      layerId: string
      width: number
      height: number
      pixels: Uint8ClampedArray
    } | null,
  ) => void
  applyEffectResult: (
    layerId: string,
    width: number,
    height: number,
    pixels: Uint8ClampedArray,
    selectionMask: SelectionMask | null,
    sourcePixels?: Uint8ClampedArray,
  ) => void
  runQuickEffect: (effectId: string) => void
  captureUpscaleTarget: (scope: 'document' | 'layer') => CapturedUpscaleTarget | null
  applyUpscale: (options: UpscaleApplyOptions) => Promise<boolean>
}

type CanvasSurfaceProps = {
  className?: string
}

export const CanvasSurface = forwardRef<CanvasSurfaceHandle, CanvasSurfaceProps>(
  function CanvasSurface({ className }, ref) {
    const viewportRef = useRef<HTMLDivElement>(null)
    const committedCanvasRef = useRef<HTMLCanvasElement>(null)
    const previewLayerCanvasRef = useRef<HTMLCanvasElement | null>(null)
    const clipScratchCanvasRef = useRef<HTMLCanvasElement | null>(null)
    const baseCanvasesRef = useRef<Map<string, LayerCanvasBuffer>>(new Map())
    const layerCanvasesRef = useRef<Map<string, LayerCanvasBuffer>>(new Map())
    const stampCacheRef = useRef<Map<string, HTMLCanvasElement>>(new Map())
    const dprRef = useRef(1)

    const currentStrokeRef = useRef<Stroke | null>(null)
    const activeLassoPointsRef = useRef<SelectionPoint[] | null>(null)
    const activeCombineModeRef = useRef<SelectionCombineMode>('replace')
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
    const thumbCanvasRef = useRef<HTMLCanvasElement | null>(null)
    const thumbTimerRef = useRef<number | undefined>(undefined)

    const [liveLassoPath, setLiveLassoPath] = useState<SelectionPoint[] | null>(null)
    const [hoverCursor, setHoverCursor] = useState<string>('')
    const [activeDragKind, setActiveDragKind] = useState<'move' | 'handle' | 'rotate' | null>(
      null,
    )
    const objectBoxRef = useRef<{ startX: number; startY: number; currX: number; currY: number } | null>(null)
    const [liveObjectBox, setLiveObjectBox] = useState<SelectionBounds | null>(null)
    const [hoveredObjectId, setHoveredObjectId] = useState<string | null>(null)

    const ops = useDrawingStore((state) => state.ops)
    const pendingBake = useDrawingStore((state) => state.pendingBake)
    const layers = useDrawingStore((state) => state.layers)
    const isolatedLayerId = useDrawingStore((state) => state.isolatedLayerId)
    const isolationBackdrop = useDrawingStore((state) => state.isolationBackdrop)
    const selection = useDrawingStore((state) => state.selection)
    const detectedObjects = useDrawingStore((state) => state.detectedObjects)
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

    function getMaxLayerDim(docW: number, docH: number): number {
      return Math.max(docW, docH, Math.floor(14000 / Math.max(1, dprRef.current)))
    }

    function ensureLayerBuffer(
      map: Map<string, LayerCanvasBuffer>,
      layerId: string,
      rect: LayerRect,
      preserveExisting: boolean,
    ): LayerCanvasBuffer {
      const dpr = dprRef.current
      const expectedW = Math.max(1, Math.round(rect.width * dpr))
      const expectedH = Math.max(1, Math.round(rect.height * dpr))
      const existing = map.get(layerId)
      if (
        existing &&
        existing.x === rect.x &&
        existing.y === rect.y &&
        existing.width === rect.width &&
        existing.height === rect.height &&
        existing.canvas.width === expectedW &&
        existing.canvas.height === expectedH
      ) {
        return existing
      }

      const next = createLayerBuffer(rect, dpr)
      if (preserveExisting && existing) {
        const ctx = next.canvas.getContext('2d')
        ctx?.drawImage(
          existing.canvas,
          existing.x,
          existing.y,
          existing.width,
          existing.height,
        )
      }
      if (existing) {
        existing.canvas.width = 0
        existing.canvas.height = 0
      }
      map.set(layerId, next)
      return next
    }

    function compositeLayersIntoContext(
      targetCtx: CanvasRenderingContext2D,
      w: number,
      h: number,
      activePreview?: { layerId: string; canvas: HTMLCanvasElement },
      ignoreIsolation = false,
    ) {
      const state = useDrawingStore.getState()
      targetCtx.clearRect(0, 0, w, h)

      const resolveSource = (lid: string): LayerCanvasBuffer | undefined =>
        activePreview && activePreview.layerId === lid
          ? { canvas: activePreview.canvas, x: 0, y: 0, width: w, height: h }
          : layerCanvasesRef.current.get(lid)

      if (!ignoreIsolation && state.isolatedLayerId) {
        const isoLayer = state.layers.find((l) => l.id === state.isolatedLayerId)
        if (!isoLayer || isoLayer.opacity <= 0) return
        const source = resolveSource(isoLayer.id)
        if (!source) return
        targetCtx.save()
        targetCtx.globalAlpha = isoLayer.opacity
        targetCtx.globalCompositeOperation = 'source-over'
        targetCtx.drawImage(source.canvas, source.x, source.y, source.width, source.height)
        targetCtx.restore()
        return
      }

      const clipScratch = clipScratchCanvasRef.current
      const clipCtx = clipScratch?.getContext('2d') ?? null

      let i = 0
      while (i < state.layers.length) {
        const base = state.layers[i]
        let groupEnd = i + 1
        while (groupEnd < state.layers.length && state.layers[groupEnd].clippingMask) {
          groupEnd++
        }

        const baseSource = resolveSource(base.id)
        const baseRendered = base.visible && base.opacity > 0 && Boolean(baseSource)
        if (baseRendered && baseSource) {
          targetCtx.save()
          targetCtx.globalAlpha = base.opacity
          targetCtx.globalCompositeOperation =
            base.blendMode === 'multiply' ? 'multiply' : 'source-over'
          targetCtx.drawImage(
            baseSource.canvas,
            baseSource.x,
            baseSource.y,
            baseSource.width,
            baseSource.height,
          )
          targetCtx.restore()

          for (let j = i + 1; j < groupEnd; j++) {
            const child = state.layers[j]
            if (!child.visible || child.opacity <= 0) continue
            const childSource = resolveSource(child.id)
            if (!childSource) continue

            if (clipScratch && clipCtx) {
              clipCtx.save()
              clipCtx.globalCompositeOperation = 'source-over'
              clipCtx.globalAlpha = 1
              clipCtx.clearRect(0, 0, w, h)
              clipCtx.drawImage(
                childSource.canvas,
                childSource.x,
                childSource.y,
                childSource.width,
                childSource.height,
              )
              clipCtx.globalCompositeOperation = 'destination-in'
              clipCtx.drawImage(
                baseSource.canvas,
                baseSource.x,
                baseSource.y,
                baseSource.width,
                baseSource.height,
              )
              clipCtx.restore()

              targetCtx.save()
              targetCtx.globalAlpha = child.opacity * base.opacity
              targetCtx.globalCompositeOperation =
                child.blendMode === 'multiply' ? 'multiply' : 'source-over'
              targetCtx.drawImage(clipScratch, 0, 0, w, h)
              targetCtx.restore()
            } else {
              targetCtx.save()
              targetCtx.globalAlpha = child.opacity * base.opacity
              targetCtx.globalCompositeOperation =
                child.blendMode === 'multiply' ? 'multiply' : 'source-over'
              targetCtx.drawImage(
                childSource.canvas,
                childSource.x,
                childSource.y,
                childSource.width,
                childSource.height,
              )
              targetCtx.restore()
            }
          }
        }

        i = groupEnd
      }
    }

    function compositeAllLayers(
      activePreview?: { layerId: string; canvas: HTMLCanvasElement },
      ignoreIsolation = false,
    ) {
      const committedCtx = committedCanvasRef.current?.getContext('2d')
      if (!committedCtx) return
      const state = useDrawingStore.getState()
      compositeLayersIntoContext(
        committedCtx,
        state.documentWidth,
        state.documentHeight,
        activePreview,
        ignoreIsolation,
      )
    }

    function sampleCompositeTransparentPixels(w: number, h: number): Uint8ClampedArray {
      const temp = document.createElement('canvas')
      temp.width = w
      temp.height = h
      const ctx = temp.getContext('2d')
      if (!ctx) {
        temp.width = 0
        temp.height = 0
        return new Uint8ClampedArray(w * h * 4)
      }
      compositeLayersIntoContext(ctx, w, h, undefined, true)
      const data = new Uint8ClampedArray(ctx.getImageData(0, 0, w, h).data)
      temp.width = 0
      temp.height = 0
      return data
    }

    function ensureFloatingCutout(sel: SelectionState): CutoutPayload {
      if (floatingCutoutRef.current) return floatingCutoutRef.current
      const layerBuffer = layerCanvasesRef.current.get(sel.layerId)
      const cutout = extractCutoutFromCanvas(
        layerBuffer,
        sel.polygon,
        sel.bounds,
        sel.mask,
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
      const layerBuffer = layerCanvasesRef.current.get(sel.layerId)
      if (layerBuffer) {
        previewCtx.drawImage(
          layerBuffer.canvas,
          layerBuffer.x,
          layerBuffer.y,
          layerBuffer.width,
          layerBuffer.height,
        )
      }
      renderCutoutPreview(
        previewCtx,
        stampCacheRef.current,
        sel.polygon,
        cutout,
        sel.transform,
        sel.mask,
      )
      compositeAllLayers({ layerId: sel.layerId, canvas: preview })
    }

    function scheduleLayerThumbnailsUpdate() {
      window.clearTimeout(thumbTimerRef.current)
      thumbTimerRef.current = window.setTimeout(() => {
        const state = useDrawingStore.getState()
        const w = state.documentWidth
        const h = state.documentHeight
        const thumbSize = 32

        if (!thumbCanvasRef.current) {
          const canvas = document.createElement('canvas')
          canvas.width = thumbSize
          canvas.height = thumbSize
          thumbCanvasRef.current = canvas
        }
        const thumbCanvas = thumbCanvasRef.current
        const thumbCtx = thumbCanvas.getContext('2d')
        if (!thumbCtx) return

        const scale = Math.min(thumbSize / w, thumbSize / h)
        const dw = Math.max(1, Math.round(w * scale))
        const dh = Math.max(1, Math.round(h * scale))
        const dx = Math.floor((thumbSize - dw) / 2)
        const dy = Math.floor((thumbSize - dh) / 2)

        const nextThumbs: Record<string, string> = {}
        for (const layer of state.layers) {
          const source = layerCanvasesRef.current.get(layer.id)
          if (!source) {
            nextThumbs[layer.id] = ''
            continue
          }
          thumbCtx.clearRect(0, 0, thumbSize, thumbSize)
          thumbCtx.save()
          thumbCtx.beginPath()
          thumbCtx.rect(dx, dy, dw, dh)
          thumbCtx.clip()
          thumbCtx.drawImage(
            source.canvas,
            dx + source.x * scale,
            dy + source.y * scale,
            source.width * scale,
            source.height * scale,
          )
          thumbCtx.restore()
          nextThumbs[layer.id] = thumbCanvas.toDataURL('image/png')
        }

        const prev = state.layerThumbnails
        const prevKeys = Object.keys(prev)
        const nextKeys = Object.keys(nextThumbs)
        const unchanged =
          prevKeys.length === nextKeys.length &&
          nextKeys.every((k) => prev[k] === nextThumbs[k])
        if (!unchanged) {
          state.setLayerThumbnails(nextThumbs)
        }
      }, 100)
    }

    function sampleLogicalPixels(
      useComposite: boolean,
      activeLayerId: string,
      w: number,
      h: number,
    ): Uint8ClampedArray {
      const temp = document.createElement('canvas')
      temp.width = w
      temp.height = h
      const ctx = temp.getContext('2d')
      if (!ctx) {
        temp.width = 0
        temp.height = 0
        return new Uint8ClampedArray(w * h * 4)
      }

      if (useComposite) {
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, w, h)
        if (committedCanvasRef.current) {
          ctx.drawImage(committedCanvasRef.current, 0, 0, w, h)
        }
      } else {
        const layerBuffer = layerCanvasesRef.current.get(activeLayerId)
        if (layerBuffer) {
          ctx.drawImage(
            layerBuffer.canvas,
            layerBuffer.x,
            layerBuffer.y,
            layerBuffer.width,
            layerBuffer.height,
          )
        }
      }

      const data = new Uint8ClampedArray(ctx.getImageData(0, 0, w, h).data)
      temp.width = 0
      temp.height = 0
      return data
    }

    function sampleLayerBufferPixels(
      layerId: string,
      fallbackW: number,
      fallbackH: number,
    ): { x: number; y: number; width: number; height: number; pixels: Uint8ClampedArray } {
      const buf = layerCanvasesRef.current.get(layerId)
      if (!buf) {
        return {
          x: 0,
          y: 0,
          width: fallbackW,
          height: fallbackH,
          pixels: new Uint8ClampedArray(fallbackW * fallbackH * 4),
        }
      }
      const temp = document.createElement('canvas')
      temp.width = buf.width
      temp.height = buf.height
      const ctx = temp.getContext('2d')
      if (!ctx) {
        temp.width = 0
        temp.height = 0
        return {
          x: buf.x,
          y: buf.y,
          width: buf.width,
          height: buf.height,
          pixels: new Uint8ClampedArray(buf.width * buf.height * 4),
        }
      }
      ctx.drawImage(buf.canvas, 0, 0, buf.width, buf.height)
      const pixels = new Uint8ClampedArray(ctx.getImageData(0, 0, buf.width, buf.height).data)
      temp.width = 0
      temp.height = 0
      return { x: buf.x, y: buf.y, width: buf.width, height: buf.height, pixels }
    }

    function replaceDocumentRegionInBuffer(
      layerId: string,
      docW: number,
      docH: number,
      docPatch: Uint8ClampedArray,
    ): { x: number; y: number; width: number; height: number; pixels: Uint8ClampedArray } {
      const full = sampleLayerBufferPixels(layerId, docW, docH)
      if (full.x === 0 && full.y === 0 && full.width === docW && full.height === docH) {
        return { x: 0, y: 0, width: docW, height: docH, pixels: new Uint8ClampedArray(docPatch) }
      }
      const merged = new Uint8ClampedArray(full.pixels)
      const rowBytes = docW * 4
      const dstX = -full.x
      const dstY = -full.y
      for (let row = 0; row < docH; row++) {
        const srcOff = row * rowBytes
        const dstOff = ((dstY + row) * full.width + dstX) * 4
        merged.set(docPatch.subarray(srcOff, srcOff + rowBytes), dstOff)
      }
      return { x: full.x, y: full.y, width: full.width, height: full.height, pixels: merged }
    }

    function buildClipMaskForSelection(
      sel: SelectionState,
      w: number,
      h: number,
    ): Uint8Array {
      const out = new Uint8Array(w * h)
      if (sel.mask) {
        const m = sel.mask
        for (let row = 0; row < m.height; row++) {
          const gy = m.y + row
          if (gy < 0 || gy >= h) continue
          for (let col = 0; col < m.width; col++) {
            const gx = m.x + col
            if (gx < 0 || gx >= w) continue
            if (m.data[row * m.width + col] > 0) {
              out[gy * w + gx] = 255
            }
          }
        }
        return out
      }

      if (sel.polygon.length < 3) return out
      const temp = document.createElement('canvas')
      temp.width = w
      temp.height = h
      const ctx = temp.getContext('2d')
      if (ctx) {
        ctx.fillStyle = '#ffffff'
        ctx.beginPath()
        ctx.moveTo(sel.polygon[0].x, sel.polygon[0].y)
        for (let i = 1; i < sel.polygon.length; i++) {
          ctx.lineTo(sel.polygon[i].x, sel.polygon[i].y)
        }
        ctx.closePath()
        ctx.fill()
        const rgba = ctx.getImageData(0, 0, w, h).data
        for (let i = 0; i < out.length; i++) {
          if (rgba[i * 4 + 3] > 0) out[i] = 255
        }
      }
      temp.width = 0
      temp.height = 0
      return out
    }

    function polygonToMask(
      polygon: SelectionPoint[],
      bounds: SelectionBounds,
      docW: number,
      docH: number,
    ): SelectionMask | null {
      if (polygon.length < 3) return null
      const bx = Math.max(0, Math.floor(bounds.x))
      const by = Math.max(0, Math.floor(bounds.y))
      const bw = Math.min(docW - bx, Math.ceil(bounds.x + bounds.width) - bx)
      const bh = Math.min(docH - by, Math.ceil(bounds.y + bounds.height) - by)
      if (bw <= 0 || bh <= 0) return null

      const temp = document.createElement('canvas')
      temp.width = bw
      temp.height = bh
      const ctx = temp.getContext('2d')
      const data = new Uint8Array(bw * bh)
      if (ctx) {
        ctx.fillStyle = '#ffffff'
        ctx.beginPath()
        ctx.moveTo(polygon[0].x - bx, polygon[0].y - by)
        for (let i = 1; i < polygon.length; i++) {
          ctx.lineTo(polygon[i].x - bx, polygon[i].y - by)
        }
        ctx.closePath()
        ctx.fill()
        const rgba = ctx.getImageData(0, 0, bw, bh).data
        for (let i = 0; i < data.length; i++) {
          if (rgba[i * 4 + 3] > 127) data[i] = 255
        }
      }
      temp.width = 0
      temp.height = 0
      return { x: bx, y: by, width: bw, height: bh, data }
    }

    function selectionToMask(
      sel: SelectionState,
      docW: number,
      docH: number,
    ): SelectionMask | null {
      if (sel.mask) return sel.mask
      return polygonToMask(sel.polygon, sel.bounds, docW, docH)
    }

    function applyMaskSelection(mask: SelectionMask | null, layerId: string) {
      const store = useDrawingStore.getState()
      floatingCutoutRef.current = null
      if (!mask || mask.width <= 0 || mask.height <= 0) {
        store.clearSelection()
        return
      }
      const bounds = {
        x: mask.x,
        y: mask.y,
        width: mask.width,
        height: mask.height,
      }
      store.setSelection({
        polygon: createRectPolygon(bounds),
        bounds,
        layerId,
        mode: 'idle',
        transform: { ...DEFAULT_SELECTION_TRANSFORM },
        mask,
        outlinePath: buildMaskOutlinePath(mask),
      })
      useWorkspaceStore.getState().setPanelMode('selection', 'normal')
    }

    async function importImageAsNewLayer(name: string, bytes: Uint8Array) {
      const store = useDrawingStore.getState()
      if (store.selection) {
        commitPendingSelectionTransform()
        store.clearSelection()
      }
      const { width, height, pixels } = await decodeImageBytesToRgbaFit(
        bytes,
        guessImageMime(name),
        store.documentWidth,
        store.documentHeight,
      )
      const layerId = store.addLayer()
      store.renameLayer(layerId, extractDocumentNameFromPath(name))
      store.commitOp({
        kind: 'stamp-cutout',
        id: makeOpId('import'),
        layerId,
        cutoutId: makeOpId('img'),
        width,
        height,
        pixels,
        x: store.documentWidth / 2,
        y: store.documentHeight / 2,
        transform: { ...DEFAULT_SELECTION_TRANSFORM },
      })
    }

    function rebuildLayerBuffersAndComposite() {
      const state = useDrawingStore.getState()
      const currentLayers = state.layers
      const currentOps = state.ops
      const currentPendingBake = state.pendingBake
      const w = state.documentWidth
      const h = state.documentHeight

      const activeIds = new Set(currentLayers.map((l) => l.id))
      const retainedBaseIds = new Set(activeIds)
      for (const op of currentOps) {
        if (op.kind === 'delete-layer') retainedBaseIds.add(op.layerId)
        else if (op.kind === 'merge-down') retainedBaseIds.add(op.sourceLayerId)
      }
      for (const op of state.redoStack) {
        if (op.kind === 'delete-layer') retainedBaseIds.add(op.layerId)
        else if (op.kind === 'merge-down') retainedBaseIds.add(op.sourceLayerId)
      }
      const maxDim = getMaxLayerDim(w, h)
      const dpr = dprRef.current

      if (currentPendingBake.length > 0) {
        for (const baked of currentPendingBake) {
          if (baked.kind === 'delete-layer') continue
          const targetLayerIds =
            baked.kind === 'separate-layer'
              ? [baked.sourceLayerId, baked.targetLayerId]
              : baked.kind === 'merge-down'
                ? [baked.targetLayerId]
                : [baked.layerId]
          for (const lid of targetLayerIds) {
            if (!retainedBaseIds.has(lid)) continue
            const existingBase = baseCanvasesRef.current.get(lid) ?? null
            const nextRect = computeRequiredLayerRect(w, h, existingBase, [baked], lid, maxDim)
            const base = ensureLayerBuffer(baseCanvasesRef.current, lid, nextRect, true)
            const baseCtx = base.canvas.getContext('2d')
            if (baseCtx) {
              baseCtx.setTransform(dpr, 0, 0, dpr, -base.x * dpr, -base.y * dpr)
              renderLayerOp(baseCtx, baked, lid, stampCacheRef.current)
            }
          }
        }
        state.clearPendingBake()
      }

      for (const [id, buf] of baseCanvasesRef.current.entries()) {
        if (!retainedBaseIds.has(id)) {
          buf.canvas.width = 0
          buf.canvas.height = 0
          baseCanvasesRef.current.delete(id)
        }
      }
      for (const [id, buf] of layerCanvasesRef.current.entries()) {
        if (!activeIds.has(id)) {
          buf.canvas.width = 0
          buf.canvas.height = 0
          layerCanvasesRef.current.delete(id)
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
        if (op.kind === 'delete-layer') continue
        if (op.kind === 'separate-layer') {
          pushOp(op.sourceLayerId, op)
          if (op.targetLayerId !== op.sourceLayerId) {
            pushOp(op.targetLayerId, op)
          }
        } else if (op.kind === 'merge-down') {
          pushOp(op.targetLayerId, op)
        } else {
          pushOp(op.layerId, op)
        }
      }

      for (const layer of currentLayers) {
        const layerOps = opsByLayer.get(layer.id) ?? []
        const base = baseCanvasesRef.current.get(layer.id) ?? null
        if (!base && layerOps.length === 0) {
          const existing = layerCanvasesRef.current.get(layer.id)
          if (existing) {
            existing.canvas.width = 0
            existing.canvas.height = 0
            layerCanvasesRef.current.delete(layer.id)
          }
          continue
        }

        const targetRect = computeRequiredLayerRect(w, h, base, layerOps, layer.id, maxDim)
        const layerBuffer = ensureLayerBuffer(layerCanvasesRef.current, layer.id, targetRect, false)
        const ctx = layerBuffer.canvas.getContext('2d')
        if (!ctx) continue
        ctx.setTransform(1, 0, 0, 1, 0, 0)
        ctx.clearRect(0, 0, layerBuffer.canvas.width, layerBuffer.canvas.height)
        ctx.setTransform(dpr, 0, 0, dpr, -layerBuffer.x * dpr, -layerBuffer.y * dpr)
        if (base) ctx.drawImage(base.canvas, base.x, base.y, base.width, base.height)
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
      scheduleLayerThumbnailsUpdate()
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
        clearMask: sel.mask,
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
        window.clearTimeout(thumbTimerRef.current)
        if (thumbCanvasRef.current) {
          thumbCanvasRef.current.width = 0
          thumbCanvasRef.current.height = 0
          thumbCanvasRef.current = null
        }
        disposeLayerBufferMap(baseMap)
        disposeLayerBufferMap(layerMap)
        disposeCanvasMap(stampMap)
        if (previewLayerCanvasRef.current) {
          previewLayerCanvasRef.current.width = 0
          previewLayerCanvasRef.current.height = 0
          previewLayerCanvasRef.current = null
        }
        if (clipScratchCanvasRef.current) {
          clipScratchCanvasRef.current.width = 0
          clipScratchCanvasRef.current.height = 0
          clipScratchCanvasRef.current = null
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

      const clipScratch = clipScratchCanvasRef.current
      if (!clipScratch || clipScratch.width !== targetW || clipScratch.height !== targetH) {
        if (clipScratch) {
          clipScratch.width = 0
          clipScratch.height = 0
        }
        clipScratchCanvasRef.current = createOffscreenCanvas(docWidth, docHeight, dpr)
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
      disposeLayerBufferMap(baseCanvasesRef.current)
      disposeLayerBufferMap(layerCanvasesRef.current)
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

    // Re-composite immediately when toggling layer isolation mode.
    useEffect(() => {
      compositeAllLayers()
    }, [isolatedLayerId])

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
            const baseMap = baseCanvasesRef.current
            const existingBase = baseMap.get(item.layerId) ?? null
            const itemRect: LayerRect = {
              x: Math.floor(item.offsetX),
              y: Math.floor(item.offsetY),
              width: Math.max(1, bitmap.width),
              height: Math.max(1, bitmap.height),
            }
            const docRect: LayerRect = { x: 0, y: 0, width: w, height: h }
            let targetRect = unionLayerRects(docRect, itemRect)
            if (existingBase) {
              targetRect = unionLayerRects(targetRect, existingBase)
            }
            const base = ensureLayerBuffer(baseMap, item.layerId, targetRect, true)
            const baseCtx = base.canvas.getContext('2d')
            if (baseCtx) {
              const dpr = dprRef.current
              baseCtx.setTransform(dpr, 0, 0, dpr, -base.x * dpr, -base.y * dpr)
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
      const layerBuffer = layerCanvasesRef.current.get(stroke.layerId)
      if (layerBuffer) {
        previewCtx.drawImage(
          layerBuffer.canvas,
          layerBuffer.x,
          layerBuffer.y,
          layerBuffer.width,
          layerBuffer.height,
        )
      }
      if (stroke.alphaLocked) {
        renderStrokeWithAlphaLock(previewCtx, stroke)
      } else {
        renderStroke(previewCtx, stroke)
      }
      compositeAllLayers({ layerId: stroke.layerId, canvas: preview })
    }

    function sampleColorAtCanvasPoint(canvasX: number, canvasY: number) {
      const committed = committedCanvasRef.current
      const ctx = committed?.getContext('2d')
      if (!committed || !ctx) return
      const { documentWidth: w, documentHeight: h } = useDrawingStore.getState()
      if (canvasX < 0 || canvasX >= w || canvasY < 0 || canvasY >= h) return
      const px = Math.max(0, Math.min(committed.width - 1, Math.floor(canvasX * dprRef.current)))
      const py = Math.max(0, Math.min(committed.height - 1, Math.floor(canvasY * dprRef.current)))
      const data = ctx.getImageData(px, py, 1, 1).data
      const a = data[3] / 255
      const r = Math.round(data[0] * a + 255 * (1 - a))
      const g = Math.round(data[1] * a + 255 * (1 - a))
      const b = Math.round(data[2] * a + 255 * (1 - a))
      const hex =
        '#' +
        [r, g, b]
          .map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0'))
          .join('')
      useDrawingStore.getState().pickColorHex(hex)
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
      const canvasPt = screenToCanvasPoint(event.clientX, event.clientY)

      if (store.tool === 'eyedropper') {
        event.currentTarget.setPointerCapture(event.pointerId)
        activePointerIdRef.current = event.pointerId
        sampleColorAtCanvasPoint(canvasPt.x, canvasPt.y)
        return
      }

      const activeLayer = store.layers.find((layer) => layer.id === store.activeLayerId)
      const editableWhenIsolated = Boolean(activeLayer && store.isolatedLayerId === activeLayer.id)
      if (!activeLayer || (!activeLayer.visible && !editableWhenIsolated) || activeLayer.locked) {
        return
      }

      const activeSel = store.selection
      const effectiveCombineMode: SelectionCombineMode = event.shiftKey
        ? 'add'
        : event.altKey
          ? 'subtract'
          : store.selectionCombineMode

      // Transform interaction if Free Transform gizmo is visible or clicking inside bounds.
      if (activeSel) {
        const allowLassoCombine =
          store.tool === 'select' && effectiveCombineMode !== 'replace'
        const gizmoActive =
          activeSel.mode !== 'idle' || !isIdentityTransform(activeSel.transform)

        if (gizmoActive) {
          const hit = hitTestTransformBox(
            canvasPt,
            activeSel.bounds,
            activeSel.transform,
            store.view.scale,
            activeSel.mode,
          )
          if (hit) {
            ensureFloatingCutout(activeSel)
            event.currentTarget.setPointerCapture(event.pointerId)
            const snapTransform = { ...activeSel.transform }
            if (hit === 'body') {
              transformDragRef.current = {
                kind: 'move',
                pointerId: event.pointerId,
                startCanvas: canvasPt,
                startTransform: snapTransform,
              }
              setActiveDragKind('move')
              setHoverCursor('move')
            } else if (hit === 'rotate') {
              const center = {
                x: activeSel.bounds.x + activeSel.bounds.width / 2 + snapTransform.tx,
                y: activeSel.bounds.y + activeSel.bounds.height / 2 + snapTransform.ty,
              }
              transformDragRef.current = {
                kind: 'rotate',
                pointerId: event.pointerId,
                center,
                startAngle: Math.atan2(canvasPt.y - center.y, canvasPt.x - center.x),
                startTransform: snapTransform,
              }
              setActiveDragKind('rotate')
              setHoverCursor('grabbing')
            } else {
              transformDragRef.current = {
                kind: 'handle',
                pointerId: event.pointerId,
                handle: hit,
                startTransform: snapTransform,
              }
              setActiveDragKind('handle')
              setHoverCursor(getTransformCursor(hit, snapTransform.rotation))
            }
            return
          }
        } else if (
          store.tool === 'select' &&
          !allowLassoCombine &&
          pointInSelectionBounds(
            canvasPt.x,
            canvasPt.y,
            activeSel.bounds,
            activeSel.transform,
          )
        ) {
          store.setSelectionMode('move')
          ensureFloatingCutout(activeSel)
          event.currentTarget.setPointerCapture(event.pointerId)
          transformDragRef.current = {
            kind: 'move',
            pointerId: event.pointerId,
            startCanvas: canvasPt,
            startTransform: { ...activeSel.transform },
          }
          setActiveDragKind('move')
          setHoverCursor('move')
          return
        }
      }

      if (store.tool === 'select') {
        activeCombineModeRef.current = effectiveCombineMode
        if (activeSel && (effectiveCombineMode === 'replace' || !isIdentityTransform(activeSel.transform))) {
          commitPendingSelectionTransform()
          store.clearSelection()
        }
        event.currentTarget.setPointerCapture(event.pointerId)
        activePointerIdRef.current = event.pointerId
        activeLassoPointsRef.current = [canvasPt]
        setLiveLassoPath([canvasPt])
        return
      }

      if (store.tool === 'fill') {
        const w = store.documentWidth
        const h = store.documentHeight
        const seedX = Math.floor(canvasPt.x)
        const seedY = Math.floor(canvasPt.y)
        if (seedX < 0 || seedX >= w || seedY < 0 || seedY >= h) return

        let clipMask: Uint8Array | null = null
        if (activeSel) {
          if (!isIdentityTransform(activeSel.transform)) {
            commitPendingSelectionTransform()
            store.clearSelection()
          } else {
            clipMask = buildClipMaskForSelection(activeSel, w, h)
          }
        }

        const pixels = sampleLogicalPixels(store.sampleAllLayers, activeLayer.id, w, h)
        const region = computeRegionMask(
          pixels,
          w,
          h,
          seedX,
          seedY,
          store.fillTolerance,
          true,
          clipMask,
        )
        if (!region || region.count === 0) return

        const fillPixels = buildFillPatchFromMask(
          region,
          store.brushConfig.color,
          store.brushConfig.opacity,
        )
        store.commitOp({
          kind: 'stamp-cutout',
          id: makeOpId('fill'),
          layerId: activeLayer.id,
          cutoutId: makeOpId('fill-patch'),
          width: region.width,
          height: region.height,
          pixels: fillPixels,
          x: region.x + region.width / 2,
          y: region.y + region.height / 2,
          transform: { ...DEFAULT_SELECTION_TRANSFORM },
          alphaLocked: Boolean(activeLayer.alphaLock),
        })
        store.recordRecentColor(store.brushConfig.color)
        return
      }

      if (store.tool === 'wand') {
        const w = store.documentWidth
        const h = store.documentHeight
        const seedX = Math.floor(canvasPt.x)
        const seedY = Math.floor(canvasPt.y)
        if (seedX < 0 || seedX >= w || seedY < 0 || seedY >= h) return

        const baseMask =
          activeSel &&
          effectiveCombineMode !== 'replace' &&
          isIdentityTransform(activeSel.transform)
            ? selectionToMask(activeSel, w, h)
            : null

        if (activeSel && !baseMask) {
          commitPendingSelectionTransform()
          store.clearSelection()
        }

        const pixels = sampleLogicalPixels(store.sampleAllLayers, activeLayer.id, w, h)
        const region = computeRegionMask(
          pixels,
          w,
          h,
          seedX,
          seedY,
          store.wandTolerance,
          store.wandContiguous,
          null,
          {
            edgeAware: store.wandEdgeAware,
            cleanSpeckles: true,
            colorMode: store.wandColorMode,
            denoise: store.wandDenoise,
          },
        )
        if (!region || region.count === 0) return

        const incomingMask: SelectionMask = {
          x: region.x,
          y: region.y,
          width: region.width,
          height: region.height,
          data: region.mask,
        }

        const finalMask =
          baseMask && effectiveCombineMode !== 'replace'
            ? combineSelectionMasks(baseMask, incomingMask, effectiveCombineMode)
            : effectiveCombineMode === 'subtract'
              ? null
              : incomingMask

        applyMaskSelection(finalMask, activeLayer.id)
        return
      }

      if (store.tool === 'object-select') {
        const w = store.documentWidth
        const h = store.documentHeight

        // If the user clicked directly on a scanned scene object, select it immediately
        if (store.detectedObjects.length > 0) {
          const hitObj = store.detectedObjects.find((obj) => {
            const { x, y, width: bw, height: bh } = obj.bounds
            if (
              canvasPt.x < x ||
              canvasPt.x >= x + bw ||
              canvasPt.y < y ||
              canvasPt.y >= y + bh
            ) {
              return false
            }
            const lx = Math.floor(canvasPt.x - obj.mask.x)
            const ly = Math.floor(canvasPt.y - obj.mask.y)
            if (lx < 0 || ly < 0 || lx >= obj.mask.width || ly >= obj.mask.height) return false
            return obj.mask.data[ly * obj.mask.width + lx] !== 0
          })
          if (hitObj) {
            const baseMask =
              activeSel &&
              effectiveCombineMode !== 'replace' &&
              isIdentityTransform(activeSel.transform)
                ? selectionToMask(activeSel, w, h)
                : null
            if (activeSel && !baseMask) {
              commitPendingSelectionTransform()
              store.clearSelection()
            }
            const finalMask =
              baseMask && effectiveCombineMode !== 'replace'
                ? combineSelectionMasks(baseMask, hitObj.mask, effectiveCombineMode)
                : effectiveCombineMode === 'subtract'
                  ? null
                  : hitObj.mask
            applyMaskSelection(finalMask, activeLayer.id)
            if (effectiveCombineMode === 'replace') {
              store.clearDetectedObjects()
              setHoveredObjectId(null)
            }
            return
          }
        }

        event.currentTarget.setPointerCapture(event.pointerId)
        activePointerIdRef.current = event.pointerId
        activeCombineModeRef.current = effectiveCombineMode
        objectBoxRef.current = {
          startX: canvasPt.x,
          startY: canvasPt.y,
          currX: canvasPt.x,
          currY: canvasPt.y,
        }
        setLiveObjectBox({ x: canvasPt.x, y: canvasPt.y, width: 0, height: 0 })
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
        alphaLocked: Boolean(activeLayer.alphaLock),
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

        if (drag.kind === 'move') {
          store.updateSelectionTransform(
            computeMoveTransform({
              startTransform: drag.startTransform,
              dx: pt.x - drag.startCanvas.x,
              dy: pt.y - drag.startCanvas.y,
              constrainAxis: event.shiftKey,
            }),
          )
        } else if (drag.kind === 'handle') {
          const nextTransform = computeHandleResizeTransform({
            bounds: store.selection.bounds,
            startTransform: drag.startTransform,
            handle: drag.handle,
            pointer: pt,
            proportional: !event.shiftKey,
            fromCenter: event.altKey,
          })
          store.updateSelectionTransform(nextTransform)
        } else if (drag.kind === 'rotate') {
          store.updateSelectionTransform(
            computeRotateTransform({
              bounds: store.selection.bounds,
              startTransform: drag.startTransform,
              startAngle: drag.startAngle,
              pointer: pt,
              snap15: event.shiftKey,
            }),
          )
        }
        return
      }

      if (activePointerIdRef.current !== event.pointerId) {
        const store = useDrawingStore.getState()
        const sel = store.selection
        if (sel && (sel.mode !== 'idle' || !isIdentityTransform(sel.transform))) {
          const pt = screenToCanvasPoint(event.clientX, event.clientY)
          const hit = hitTestTransformBox(
            pt,
            sel.bounds,
            sel.transform,
            store.view.scale,
            sel.mode,
          )
          const nextCursor = getTransformCursor(hit, sel.transform.rotation)
          if (nextCursor !== hoverCursor) setHoverCursor(nextCursor)
        } else if (store.tool === 'object-select' && store.detectedObjects.length > 0) {
          const pt = screenToCanvasPoint(event.clientX, event.clientY)
          const hit = store.detectedObjects.find((obj) => {
            const { x, y, width: bw, height: bh } = obj.bounds
            if (pt.x < x || pt.x >= x + bw || pt.y < y || pt.y >= y + bh) return false
            const lx = Math.floor(pt.x - obj.mask.x)
            const ly = Math.floor(pt.y - obj.mask.y)
            if (lx < 0 || ly < 0 || lx >= obj.mask.width || ly >= obj.mask.height) return false
            return obj.mask.data[ly * obj.mask.width + lx] !== 0
          })
          const nextId = hit ? hit.id : null
          if (nextId !== hoveredObjectId) setHoveredObjectId(nextId)
          if (hoverCursor) setHoverCursor('')
        } else if (hoverCursor) {
          setHoverCursor('')
        }
        return
      }

      if (objectBoxRef.current) {
        const pt = screenToCanvasPoint(event.clientX, event.clientY)
        objectBoxRef.current.currX = pt.x
        objectBoxRef.current.currY = pt.y
        const x = Math.min(objectBoxRef.current.startX, pt.x)
        const y = Math.min(objectBoxRef.current.startY, pt.y)
        const width = Math.abs(pt.x - objectBoxRef.current.startX)
        const height = Math.abs(pt.y - objectBoxRef.current.startY)
        setLiveObjectBox({ x, y, width, height })
        return
      }

      if (useDrawingStore.getState().tool === 'eyedropper') {
        const pt = screenToCanvasPoint(event.clientX, event.clientY)
        sampleColorAtCanvasPoint(pt.x, pt.y)
        return
      }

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
        setActiveDragKind(null)
        const store = useDrawingStore.getState()
        const sel = store.selection
        if (sel && (sel.mode !== 'idle' || !isIdentityTransform(sel.transform))) {
          const pt = screenToCanvasPoint(event.clientX, event.clientY)
          const hit = hitTestTransformBox(
            pt,
            sel.bounds,
            sel.transform,
            store.view.scale,
            sel.mode,
          )
          setHoverCursor(getTransformCursor(hit, sel.transform.rotation))
        } else {
          setHoverCursor('')
        }
        return
      }

      if (activePointerIdRef.current !== event.pointerId) return
      activePointerIdRef.current = null

      if (useDrawingStore.getState().tool === 'eyedropper') {
        const ds = useDrawingStore.getState()
        ds.recordRecentColor(hsvToHex(ds.currentColor))
        return
      }

      if (objectBoxRef.current) {
        const rawBox = objectBoxRef.current
        objectBoxRef.current = null
        setLiveObjectBox(null)

        const combineMode = activeCombineModeRef.current
        activeCombineModeRef.current = 'replace'

        const store = useDrawingStore.getState()
        const activeLayer = store.layers.find((l) => l.id === store.activeLayerId)
        if (!activeLayer || !activeLayer.visible || activeLayer.locked) return

        const w = store.documentWidth
        const h = store.documentHeight
        const activeSel = store.selection
        const baseMask =
          activeSel &&
          combineMode !== 'replace' &&
          isIdentityTransform(activeSel.transform)
            ? selectionToMask(activeSel, w, h)
            : null

        if (activeSel && !baseMask) {
          commitPendingSelectionTransform()
          store.clearSelection()
        }

        const pixels = sampleLogicalPixels(store.sampleAllLayers, activeLayer.id, w, h)
        const boxX = Math.min(rawBox.startX, rawBox.currX)
        const boxY = Math.min(rawBox.startY, rawBox.currY)
        const boxW = Math.abs(rawBox.currX - rawBox.startX)
        const boxH = Math.abs(rawBox.currY - rawBox.startY)

        const incomingMask =
          boxW >= 8 && boxH >= 8
            ? selectObjectInBox(
                pixels,
                w,
                h,
                { x: boxX, y: boxY, width: boxW, height: boxH },
                { sensitivity: store.objectSelectSensitivity, refineRadius: 2 },
              )
            : selectObjectAtPoint(
                pixels,
                w,
                h,
                Math.floor(rawBox.startX),
                Math.floor(rawBox.startY),
                { sensitivity: store.objectSelectSensitivity, refineRadius: 2 },
              )

        if (!incomingMask) return

        const finalMask =
          baseMask && combineMode !== 'replace'
            ? combineSelectionMasks(baseMask, incomingMask, combineMode)
            : combineMode === 'subtract'
              ? null
              : incomingMask

        applyMaskSelection(finalMask, activeLayer.id)
        return
      }

      if (activeLassoPointsRef.current) {
        const raw = activeLassoPointsRef.current
        activeLassoPointsRef.current = null
        setLiveLassoPath(null)

        const combineMode = activeCombineModeRef.current
        activeCombineModeRef.current = 'replace'

        const polygon = simplifyPolygon(raw, 3)
        const bounds = computePolygonBounds(polygon)
        if (bounds) {
          const store = useDrawingStore.getState()
          const activeLayer = store.layers.find((l) => l.id === store.activeLayerId)
          if (activeLayer && activeLayer.visible && !activeLayer.locked) {
            floatingCutoutRef.current = null
            const existing = store.selection
            if (
              combineMode !== 'replace' &&
              existing &&
              isIdentityTransform(existing.transform)
            ) {
              const w = store.documentWidth
              const h = store.documentHeight
              const baseMask = selectionToMask(existing, w, h)
              const incomingMask = polygonToMask(polygon, bounds, w, h)
              if (baseMask && incomingMask) {
                const combined = combineSelectionMasks(baseMask, incomingMask, combineMode)
                applyMaskSelection(combined, activeLayer.id)
                return
              }
            }

            if (combineMode !== 'subtract') {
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
        updateSelectionTransform: (patch) => {
          const store = useDrawingStore.getState()
          if (!store.selection) return
          ensureFloatingCutout(store.selection)
          store.updateSelectionTransform(patch)
        },
        resetSelectionTransform: () => {
          const store = useDrawingStore.getState()
          if (!store.selection) return
          store.updateSelectionTransform({ ...DEFAULT_SELECTION_TRANSFORM })
        },
        nudgeSelection: (dx, dy) => {
          const store = useDrawingStore.getState()
          const sel = store.selection
          if (!sel) return
          if (sel.mode === 'idle') {
            store.setSelectionMode('move')
          }
          ensureFloatingCutout(sel)
          store.updateSelectionTransform({
            tx: sel.transform.tx + dx,
            ty: sel.transform.ty + dy,
          })
        },
        flipSelection: () => {
          const store = useDrawingStore.getState()
          if (!store.selection) return
          ensureFloatingCutout(store.selection)
          store.flipSelectionHorizontal()
        },
        invertSelection: () => {
          const store = useDrawingStore.getState()
          const sel = store.selection
          if (!sel || !isIdentityTransform(sel.transform)) return
          const mask = selectionToMask(sel, store.documentWidth, store.documentHeight)
          if (!mask) return
          const inverted = invertSelectionMask(mask, store.documentWidth, store.documentHeight)
          applyMaskSelection(inverted, sel.layerId)
        },
        expandSelection: () => {
          const store = useDrawingStore.getState()
          const sel = store.selection
          if (!sel || !isIdentityTransform(sel.transform)) return
          const mask = selectionToMask(sel, store.documentWidth, store.documentHeight)
          if (!mask) return
          const expanded = morphSelectionMask(
            mask,
            store.documentWidth,
            store.documentHeight,
            'expand',
          )
          applyMaskSelection(expanded, sel.layerId)
        },
        contractSelection: () => {
          const store = useDrawingStore.getState()
          const sel = store.selection
          if (!sel || !isIdentityTransform(sel.transform)) return
          const mask = selectionToMask(sel, store.documentWidth, store.documentHeight)
          if (!mask) return
          const contracted = morphSelectionMask(
            mask,
            store.documentWidth,
            store.documentHeight,
            'contract',
          )
          applyMaskSelection(contracted, sel.layerId)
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
            clearMask: sel.mask,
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
            clearMask: sel.mask,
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

          const pasteCenterX =
            clip.width >= store.documentWidth
              ? store.documentWidth / 2
              : clamp(clip.originX + 24, clip.width / 2, store.documentWidth - clip.width / 2)
          const pasteCenterY =
            clip.height >= store.documentHeight
              ? store.documentHeight / 2
              : clamp(clip.originY + 24, clip.height / 2, store.documentHeight - clip.height / 2)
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
            clearMask: sel.mask,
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
        mergeActiveLayerDown: () => {
          commitPendingSelectionTransform()
          rebuildLayerBuffersAndComposite()
          const state = useDrawingStore.getState()
          const idx = state.layers.findIndex((l) => l.id === state.activeLayerId)
          if (idx <= 0) return

          const source = state.layers[idx]
          const target = state.layers[idx - 1]
          if (!source || !target || source.locked || target.locked) return

          const w = state.documentWidth
          const h = state.documentHeight
          const targetBuf = layerCanvasesRef.current.get(target.id)
          const sourceBuf = layerCanvasesRef.current.get(source.id)

          let mergedRect: LayerRect = { x: 0, y: 0, width: w, height: h }
          if (targetBuf) mergedRect = unionLayerRects(mergedRect, targetBuf)
          if (sourceBuf) mergedRect = unionLayerRects(mergedRect, sourceBuf)

          const mergedCanvas = document.createElement('canvas')
          mergedCanvas.width = mergedRect.width
          mergedCanvas.height = mergedRect.height
          const mCtx = mergedCanvas.getContext('2d')
          if (!mCtx) {
            mergedCanvas.width = 0
            mergedCanvas.height = 0
            return
          }

          mCtx.save()
          mCtx.translate(-mergedRect.x, -mergedRect.y)
          if (targetBuf) {
            mCtx.drawImage(
              targetBuf.canvas,
              targetBuf.x,
              targetBuf.y,
              targetBuf.width,
              targetBuf.height,
            )
          }

          if (sourceBuf && source.visible && source.opacity > 0) {
            if (source.clippingMask) {
              let baseIdx = idx - 1
              while (baseIdx > 0 && state.layers[baseIdx].clippingMask) {
                baseIdx--
              }
              const baseLayer = state.layers[baseIdx]
              const baseBuf = baseLayer ? layerCanvasesRef.current.get(baseLayer.id) : undefined
              if (baseBuf) {
                const scratch = document.createElement('canvas')
                scratch.width = mergedRect.width
                scratch.height = mergedRect.height
                const sCtx = scratch.getContext('2d')
                if (sCtx) {
                  sCtx.save()
                  sCtx.translate(-mergedRect.x, -mergedRect.y)
                  sCtx.drawImage(
                    sourceBuf.canvas,
                    sourceBuf.x,
                    sourceBuf.y,
                    sourceBuf.width,
                    sourceBuf.height,
                  )
                  sCtx.globalCompositeOperation = 'destination-in'
                  sCtx.drawImage(baseBuf.canvas, baseBuf.x, baseBuf.y, baseBuf.width, baseBuf.height)
                  sCtx.restore()

                  mCtx.save()
                  mCtx.globalAlpha = source.opacity
                  mCtx.globalCompositeOperation =
                    source.blendMode === 'multiply' ? 'multiply' : 'source-over'
                  mCtx.drawImage(scratch, mergedRect.x, mergedRect.y, mergedRect.width, mergedRect.height)
                  mCtx.restore()
                }
                scratch.width = 0
                scratch.height = 0
              }
            } else {
              mCtx.save()
              mCtx.globalAlpha = source.opacity
              mCtx.globalCompositeOperation =
                source.blendMode === 'multiply' ? 'multiply' : 'source-over'
              mCtx.drawImage(
                sourceBuf.canvas,
                sourceBuf.x,
                sourceBuf.y,
                sourceBuf.width,
                sourceBuf.height,
              )
              mCtx.restore()
            }
          }
          mCtx.restore()

          const mergedPixels = new Uint8ClampedArray(
            mCtx.getImageData(0, 0, mergedRect.width, mergedRect.height).data,
          )
          mergedCanvas.width = 0
          mergedCanvas.height = 0

          state.mergeLayerDown({
            kind: 'merge-down',
            id: makeOpId('merge'),
            sourceLayerId: source.id,
            sourceLayer: { ...source },
            sourceIndex: idx,
            targetLayerId: target.id,
            cutoutId: makeOpId('mergeimg'),
            width: mergedRect.width,
            height: mergedRect.height,
            pixels: mergedPixels,
            offsetX: mergedRect.x,
            offsetY: mergedRect.y,
          })
        },
        defringeActiveLayer: (radius = 2) => {
          commitPendingSelectionTransform()
          rebuildLayerBuffersAndComposite()
          const state = useDrawingStore.getState()
          const activeLayer = state.layers.find((l) => l.id === state.activeLayerId)
          if (!activeLayer || activeLayer.locked) return

          const w = state.documentWidth
          const h = state.documentHeight
          const sel = state.selection
          const mask =
            sel && sel.layerId === activeLayer.id
              ? (sel.mask ?? polygonToMask(sel.polygon, sel.bounds, w, h))
              : null

          if (mask) {
            const orig = sampleLogicalPixels(false, activeLayer.id, w, h)
            const cleaned = defringeRgbaEdges(orig, w, h, radius, 0.88)
            const maskedPixels = compositeEffectWithSelection(orig, cleaned, w, h, mask)
            const merged = replaceDocumentRegionInBuffer(activeLayer.id, w, h, maskedPixels)
            state.commitOp({
              kind: 'apply-effect',
              id: makeOpId('defringe'),
              layerId: activeLayer.id,
              cutoutId: makeOpId('defringeimg'),
              width: merged.width,
              height: merged.height,
              pixels: merged.pixels,
              offsetX: merged.x,
              offsetY: merged.y,
            })
          } else {
            const full = sampleLayerBufferPixels(activeLayer.id, w, h)
            const cleaned = defringeRgbaEdges(full.pixels, full.width, full.height, radius, 0.88)
            state.commitOp({
              kind: 'apply-effect',
              id: makeOpId('defringe'),
              layerId: activeLayer.id,
              cutoutId: makeOpId('defringeimg'),
              width: full.width,
              height: full.height,
              pixels: cleaned,
              offsetX: full.x,
              offsetY: full.y,
            })
          }
          compositeAllLayers()
        },
        removeBackgroundActiveLayer: () => {
          commitPendingSelectionTransform()
          rebuildLayerBuffersAndComposite()
          const state = useDrawingStore.getState()
          const activeLayer = state.layers.find((l) => l.id === state.activeLayerId)
          if (!activeLayer || activeLayer.locked) return

          const w = state.documentWidth
          const h = state.documentHeight
          const full = sampleLayerBufferPixels(activeLayer.id, w, h)
          const { pixels: cleaned, removedCount } = removeBackgroundBorderSeeds(
            full.pixels,
            full.width,
            full.height,
            {
              tolerance: state.wandTolerance + 9,
              defringeRadius: 2,
              denoise: true,
            },
          )
          if (removedCount === 0) return
          if (state.selection) {
            state.clearSelection()
          }

          state.commitOp({
            kind: 'apply-effect',
            id: makeOpId('rmbg'),
            layerId: activeLayer.id,
            cutoutId: makeOpId('rmbgimg'),
            width: full.width,
            height: full.height,
            pixels: cleaned,
            offsetX: full.x,
            offsetY: full.y,
          })
          compositeAllLayers()
        },
        selectSubject: () => {
          commitPendingSelectionTransform()
          rebuildLayerBuffersAndComposite()
          const state = useDrawingStore.getState()
          const activeLayer = state.layers.find((l) => l.id === state.activeLayerId)
          if (!activeLayer || !activeLayer.visible) return

          const w = state.documentWidth
          const h = state.documentHeight
          const pixels = sampleLogicalPixels(state.sampleAllLayers, activeLayer.id, w, h)
          const subjectMask = selectMainSubject(pixels, w, h, {
            sensitivity: state.objectSelectSensitivity,
          })
          if (!subjectMask) return

          const combineMode = state.selectionCombineMode
          const baseMask =
            state.selection &&
            combineMode !== 'replace' &&
            isIdentityTransform(state.selection.transform)
              ? selectionToMask(state.selection, w, h)
              : null

          const finalMask =
            baseMask && combineMode !== 'replace'
              ? combineSelectionMasks(baseMask, subjectMask, combineMode)
              : combineMode === 'subtract'
                ? null
                : subjectMask

          state.clearDetectedObjects()
          applyMaskSelection(finalMask, activeLayer.id)
        },
        scanSceneObjects: () => {
          commitPendingSelectionTransform()
          rebuildLayerBuffersAndComposite()
          const state = useDrawingStore.getState()
          const activeLayer = state.layers.find((l) => l.id === state.activeLayerId)
          if (!activeLayer || !activeLayer.visible) return 0

          const w = state.documentWidth
          const h = state.documentHeight
          const pixels = sampleLogicalPixels(state.sampleAllLayers, activeLayer.id, w, h)
          const found = detectSceneObjects(pixels, w, h, {
            maxObjects: 10,
            sensitivity: state.objectSelectSensitivity,
          })
          state.setDetectedObjects(found)
          return found.length
        },
        refineSelection: () => {
          const state = useDrawingStore.getState()
          const sel = state.selection
          if (!sel || !isIdentityTransform(sel.transform)) return
          rebuildLayerBuffersAndComposite()
          const w = state.documentWidth
          const h = state.documentHeight
          const mask = selectionToMask(sel, w, h)
          if (!mask) return
          const pixels = sampleLogicalPixels(state.sampleAllLayers, sel.layerId, w, h)
          const refined = refineSelectionMask(pixels, w, h, mask, 3)
          if (!refined) return
          applyMaskSelection(refined, sel.layerId)
        },
        exportPng: () => {
          const committed = committedCanvasRef.current
          if (!committed) return
          const { documentWidth: w, documentHeight: h, documentName, isolatedLayerId: iso } =
            useDrawingStore.getState()
          if (iso) compositeAllLayers(undefined, true)
          void canvasToImageBytes(committed, w, h, 'image/png', '#ffffff')
            .then((bytes) => savePng(bytes, `${documentName}.png`))
            .finally(() => {
              if (iso) compositeAllLayers()
            })
        },
        exportJpeg: () => {
          const committed = committedCanvasRef.current
          if (!committed) return
          const { documentWidth: w, documentHeight: h, documentName, isolatedLayerId: iso } =
            useDrawingStore.getState()
          if (iso) compositeAllLayers(undefined, true)
          void canvasToImageBytes(committed, w, h, 'image/jpeg', '#ffffff', 0.92)
            .then((bytes) => saveJpeg(bytes, `${documentName}.jpg`))
            .finally(() => {
              if (iso) compositeAllLayers()
            })
        },
        exportSvg: (scope) => {
          commitPendingSelectionTransform()
          rebuildLayerBuffersAndComposite()
          const state = useDrawingStore.getState()
          const w = state.documentWidth
          const h = state.documentHeight
          if (scope === 'layer') {
            const active = state.layers.find((l) => l.id === state.activeLayerId)
            if (!active) return
            const pixels = sampleLogicalPixels(false, active.id, w, h)
            const svg = traceRgbaToSvg(pixels, w, h)
            void saveSvg(svg, `${active.name}.svg`)
            return
          }
          const pixels = sampleCompositeTransparentPixels(w, h)
          const svg = traceRgbaToSvg(pixels, w, h)
          void saveSvg(svg, `${state.documentName}.svg`)
        },
        importImageFile: (name, bytes) => importImageAsNewLayer(name, bytes),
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
          const wasIsolated = Boolean(state.isolatedLayerId)
          if (wasIsolated) compositeAllLayers(undefined, true)
          try {
            return await encodeOraFromLayerCanvases({
              width: state.documentWidth,
              height: state.documentHeight,
              dpi: state.documentDpi,
              layers: state.layers,
              layerCanvases: layerCanvasesRef.current,
              compositeCanvas: committed,
              activeLayerId: state.activeLayerId,
              activeBrushId: state.activeBrushId,
            })
          } finally {
            if (wasIsolated) compositeAllLayers()
          }
        },
        hasPendingTransform: () => {
          const sel = useDrawingStore.getState().selection
          return Boolean(sel && !isIdentityTransform(sel.transform))
        },
        captureThumbnailDataUrl: (maxSize = 160) => {
          const committed = committedCanvasRef.current
          if (!committed) return null
          const { documentWidth: w, documentHeight: h, isolatedLayerId: iso } =
            useDrawingStore.getState()
          if (w <= 0 || h <= 0) return null
          if (iso) compositeAllLayers(undefined, true)
          const scale = Math.min(maxSize / w, maxSize / h, 1)
          const tw = Math.max(1, Math.round(w * scale))
          const th = Math.max(1, Math.round(h * scale))
          const temp = document.createElement('canvas')
          temp.width = tw
          temp.height = th
          const ctx = temp.getContext('2d')
          let dataUrl: string | null = null
          if (ctx) {
            ctx.fillStyle = '#ffffff'
            ctx.fillRect(0, 0, tw, th)
            ctx.imageSmoothingEnabled = true
            ctx.imageSmoothingQuality = 'high'
            ctx.drawImage(committed, 0, 0, tw, th)
            dataUrl = temp.toDataURL('image/png')
          }
          temp.width = 0
          temp.height = 0
          if (iso) compositeAllLayers()
          return dataUrl
        },
        captureEffectTarget: (layerId?: string) => {
          commitPendingSelectionTransform()
          rebuildLayerBuffersAndComposite()
          const state = useDrawingStore.getState()
          const targetLayer =
            (layerId ? state.layers.find((l) => l.id === layerId) : undefined) ??
            state.layers.find((l) => l.id === state.activeLayerId)
          if (!targetLayer) return null
          const w = state.documentWidth
          const h = state.documentHeight
          const pixels = sampleLogicalPixels(false, targetLayer.id, w, h)
          const sel = state.selection
          let selectionMask: SelectionMask | null = null
          if (sel && sel.layerId === targetLayer.id) {
            selectionMask = sel.mask ?? polygonToMask(sel.polygon, sel.bounds, w, h)
          }
          return {
            layerId: targetLayer.id,
            layerName: targetLayer.name,
            locked: targetLayer.locked,
            width: w,
            height: h,
            pixels,
            selectionMask,
          }
        },
        setEffectPreview: (preview) => {
          if (!preview) {
            compositeAllLayers()
            return
          }
          const previewCanvas = previewLayerCanvasRef.current
          const previewCtx = previewCanvas?.getContext('2d')
          if (!previewCanvas || !previewCtx) return

          const { documentWidth: docW, documentHeight: docH } = useDrawingStore.getState()
          const temp = document.createElement('canvas')
          temp.width = Math.max(1, preview.width)
          temp.height = Math.max(1, preview.height)
          const tempCtx = temp.getContext('2d')
          if (tempCtx && preview.width > 0 && preview.height > 0) {
            tempCtx.putImageData(
              new ImageData(new Uint8ClampedArray(preview.pixels), preview.width, preview.height),
              0,
              0,
            )
            previewCtx.clearRect(0, 0, docW, docH)
            previewCtx.drawImage(temp, 0, 0, docW, docH)
          }
          temp.width = 0
          temp.height = 0
          compositeAllLayers({ layerId: preview.layerId, canvas: previewCanvas })
        },
        applyEffectResult: (
          layerId,
          width,
          height,
          pixels,
          selectionMask,
          sourcePixels,
        ) => {
          const state = useDrawingStore.getState()
          const targetLayer = state.layers.find((l) => l.id === layerId)
          if (!targetLayer || targetLayer.locked) return

          let finalPixels = pixels
          if (selectionMask) {
            const orig = sourcePixels ?? sampleLogicalPixels(false, layerId, width, height)
            finalPixels = compositeEffectWithSelection(
              orig,
              pixels,
              width,
              height,
              selectionMask,
            )
          }

          const merged = replaceDocumentRegionInBuffer(layerId, width, height, finalPixels)
          state.commitOp({
            kind: 'apply-effect',
            id: makeOpId('effect'),
            layerId,
            cutoutId: makeOpId('fximg'),
            width: merged.width,
            height: merged.height,
            pixels: merged.pixels,
            offsetX: merged.x,
            offsetY: merged.y,
          })
          compositeAllLayers()
        },
        runQuickEffect: (effectId) => {
          commitPendingSelectionTransform()
          rebuildLayerBuffersAndComposite()
          const state = useDrawingStore.getState()
          const activeLayer = state.layers.find((l) => l.id === state.activeLayerId)
          if (!activeLayer || activeLayer.locked) return
          const def = findEffectById(effectId)
          if (!def || def.engine !== 'local') return

          const w = state.documentWidth
          const h = state.documentHeight
          const orig = sampleLogicalPixels(false, activeLayer.id, w, h)
          const defaultParams = getDefaultEffectParams(def)
          const localParams: Record<string, number | boolean | string> = {}
          for (const [k, v] of Object.entries(defaultParams)) {
            if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string') {
              localParams[k] = v
            }
          }
          const filtered = runLocalEffect(effectId, orig, w, h, localParams)
          const sel = state.selection
          const mask =
            sel && sel.layerId === activeLayer.id
              ? (sel.mask ?? polygonToMask(sel.polygon, sel.bounds, w, h))
              : null
          const finalPixels = mask
            ? compositeEffectWithSelection(orig, filtered, w, h, mask)
            : filtered

          const merged = replaceDocumentRegionInBuffer(activeLayer.id, w, h, finalPixels)
          state.commitOp({
            kind: 'apply-effect',
            id: makeOpId('effect'),
            layerId: activeLayer.id,
            cutoutId: makeOpId('fximg'),
            width: merged.width,
            height: merged.height,
            pixels: merged.pixels,
            offsetX: merged.x,
            offsetY: merged.y,
          })
        },
        captureUpscaleTarget: (scope) => {
          commitPendingSelectionTransform()
          rebuildLayerBuffersAndComposite()
          const state = useDrawingStore.getState()
          const activeLayer = state.layers.find((l) => l.id === state.activeLayerId)
          if (!activeLayer) return null
          const w = state.documentWidth
          const h = state.documentHeight

          let pixels: Uint8ClampedArray
          if (scope === 'document') {
            const temp = document.createElement('canvas')
            temp.width = w
            temp.height = h
            const ctx = temp.getContext('2d')
            if (ctx) {
              ctx.fillStyle = '#ffffff'
              ctx.fillRect(0, 0, w, h)
              compositeLayersIntoContext(ctx, w, h, undefined, true)
              pixels = new Uint8ClampedArray(ctx.getImageData(0, 0, w, h).data)
            } else {
              pixels = new Uint8ClampedArray(w * h * 4)
            }
            temp.width = 0
            temp.height = 0
          } else {
            pixels = sampleLogicalPixels(false, activeLayer.id, w, h)
          }

          return {
            layerId: activeLayer.id,
            layerName: activeLayer.name,
            layerCount: state.layers.length,
            locked: activeLayer.locked,
            width: w,
            height: h,
            pixels,
          }
        },
        applyUpscale: async ({ scope, factor, algorithm, sharpen, denoise, onProgress, signal }) => {
          commitPendingSelectionTransform()
          rebuildLayerBuffersAndComposite()
          const state = useDrawingStore.getState()
          const w = state.documentWidth
          const h = state.documentHeight
          const useAi = isAiUpscaleAlgorithm(algorithm)

          if (scope === 'document') {
            const nextW = w * factor
            const nextH = h * factor
            if (nextW > MAX_CANVAS_DIMENSION || nextH > MAX_CANVAS_DIMENSION) {
              return false
            }

            const layerEntries: Array<{
              layerId: string
              orig: Uint8ClampedArray
              bounds: NonNullable<ReturnType<typeof findOpaqueBounds>>
            }> = []

            for (const layer of state.layers) {
              const orig = sampleLogicalPixels(false, layer.id, w, h)
              const bounds = findOpaqueBounds(orig, w, h)
              if (bounds) layerEntries.push({ layerId: layer.id, orig, bounds })
            }

            const layerBitmaps: LoadedLayerBitmap[] = []
            for (let i = 0; i < layerEntries.length; i++) {
              const { layerId, orig, bounds } = layerEntries[i]
              if (useAi) {
                const subW = bounds.width
                const subH = bounds.height
                const subPixels = new Uint8ClampedArray(subW * subH * 4)
                for (let row = 0; row < subH; row++) {
                  const srcStart = ((bounds.y + row) * w + bounds.x) * 4
                  subPixels.set(orig.subarray(srcStart, srcStart + subW * 4), row * subW * 4)
                }
                const upscaled = await upscaleRgbaAi(subPixels, subW, subH, factor, algorithm, {
                  signal,
                  onProgress: (pct) => {
                    onProgress?.(Math.round((i * 100 + pct) / Math.max(1, layerEntries.length)))
                  },
                })
                const pngBytes = await rgbaToPngBytes(
                  upscaled.pixels,
                  upscaled.width,
                  upscaled.height,
                )
                layerBitmaps.push({
                  layerId,
                  pngBytes,
                  offsetX: bounds.x * factor,
                  offsetY: bounds.y * factor,
                })
              } else {
                const upscaled = upscaleRgba(orig, w, h, factor, algorithm, sharpen, denoise ?? 0.25)
                const pngBytes = await rgbaToPngBytes(
                  upscaled.pixels,
                  upscaled.width,
                  upscaled.height,
                )
                layerBitmaps.push({
                  layerId,
                  pngBytes,
                  offsetX: 0,
                  offsetY: 0,
                })
              }
            }

            state.loadDocument({
              width: nextW,
              height: nextH,
              dpi: state.documentDpi,
              layers: state.layers.map((l) => ({ ...l })),
              activeLayerId: state.activeLayerId,
              activeBrushId: state.activeBrushId,
              filePath: state.filePath,
              documentName: state.documentName,
              layerBitmaps,
              isDirty: true,
            })
            return true
          }

          const activeLayer = state.layers.find((l) => l.id === state.activeLayerId)
          if (!activeLayer || activeLayer.locked) return false
          const full = sampleLayerBufferPixels(activeLayer.id, w, h)
          const bounds = findOpaqueBounds(full.pixels, full.width, full.height)
          if (!bounds) return false

          const subW = bounds.width
          const subH = bounds.height
          const subPixels = new Uint8ClampedArray(subW * subH * 4)
          for (let row = 0; row < subH; row++) {
            const srcStart = ((bounds.y + row) * full.width + bounds.x) * 4
            subPixels.set(full.pixels.subarray(srcStart, srcStart + subW * 4), row * subW * 4)
          }

          const up = useAi
            ? await upscaleRgbaAi(subPixels, subW, subH, factor, algorithm, { onProgress, signal })
            : upscaleRgba(subPixels, subW, subH, factor, algorithm, sharpen, denoise ?? 0.25)
          const centerX = full.x + bounds.x + subW / 2
          const centerY = full.y + bounds.y + subH / 2
          const dstLeft = Math.round(centerX - up.width / 2)
          const dstTop = Math.round(centerY - up.height / 2)

          state.commitOp({
            kind: 'apply-effect',
            id: makeOpId('upscale'),
            layerId: activeLayer.id,
            cutoutId: makeOpId('upimg'),
            width: up.width,
            height: up.height,
            pixels: up.pixels,
            offsetX: dstLeft,
            offsetY: dstTop,
          })
          compositeAllLayers()
          return true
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
          const gizmo = showBox
            ? computeTransformBoxGeometry(selection.bounds, selection.transform, view.scale)
            : null
          const handleSize = 9 / Math.max(0.05, view.scale)
          const knobRadius = 5.5 / Math.max(0.05, view.scale)
          const pivotArm = 5 / Math.max(0.05, view.scale)

          let hudLabel = ''
          let hudAnchor: SelectionPoint | null = null
          if (gizmo) {
            if (activeDragKind === 'rotate') {
              hudLabel = `${Math.round(gizmo.angleDeg)}°`
            } else if (activeDragKind === 'move') {
              hudLabel = `Δ ${Math.round(tx)}, ${Math.round(ty)} px`
            } else {
              hudLabel = `${Math.round(gizmo.widthPx)} × ${Math.round(gizmo.heightPx)} px (${Math.round(Math.abs(scaleX) * 100)}%)`
            }
            const bottomY = Math.max(...gizmo.corners.map((c) => c.y))
            hudAnchor = {
              x: gizmo.center.x,
              y: bottomY + 10 / Math.max(0.05, view.scale),
            }
          }

          return {
            transformAttr,
            ptsAttr,
            outlinePath: selection.outlinePath,
            showBox,
            bounds: selection.bounds,
            gizmo,
            handleSize,
            knobRadius,
            pivotArm,
            hudLabel,
            hudAnchor,
          }
        })()
      : null

    const sizePreview =
      sizePreviewVisible && (tool === 'brush' || tool === 'eraser')
        ? (() => {
            const activeConfig = tool === 'brush' ? brushConfig : eraserConfig
            const previewKind: BrushKind = tool === 'eraser' ? 'pen' : activeBrushId
            const diameter = Math.max(
              2,
              computeBrushDiameter(activeConfig.size, previewKind, 0.5, false) * view.scale,
            )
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

    async function handleDrop(event: React.DragEvent<HTMLDivElement>) {
      event.preventDefault()
      const file = event.dataTransfer?.files?.[0]
      if (!file) return
      const lower = file.name.toLowerCase()
      const bytes = new Uint8Array(await file.arrayBuffer())

      if (lower.endsWith('.ora')) {
        const parsed = await decodeOraBytes(bytes)
        useDrawingStore.getState().loadDocument({
          width: parsed.width,
          height: parsed.height,
          dpi: parsed.dpi,
          layers: parsed.layers.map((item) => item.layer),
          activeLayerId: parsed.activeLayerId,
          activeBrushId: parsed.activeBrushId,
          filePath: null,
          documentName: extractDocumentNameFromPath(file.name),
          layerBitmaps: parsed.layers.map((item) => ({
            layerId: item.layer.id,
            pngBytes: item.pngBytes,
            offsetX: item.offsetX,
            offsetY: item.offsetY,
          })),
          isDirty: false,
        })
        await clearAutosaveDraft().catch(() => {})
        return
      }

      if (/\.(png|jpe?g|webp|bmp)$/i.test(lower)) {
        await importImageAsNewLayer(file.name, bytes)
      }
    }

    return (
      <div
        ref={viewportRef}
        className={[
          styles.viewport,
          tool === 'eyedropper' ? styles.eyedropperCursor : '',
          className,
        ]
          .filter(Boolean)
          .join(' ')}
        style={selectionSvg?.showBox && hoverCursor ? { cursor: hoverCursor } : undefined}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={() => {
          lastPointerViewportRef.current = null
          if (hoverCursor && !transformDragRef.current) setHoverCursor('')
        }}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => {
          void handleDrop(event).catch((err) => {
            console.error('Sürükle-bırak içe aktarma hatası:', err)
          })
        }}
      >
        <div
          className={[
            styles.stage,
            isolatedLayerId
              ? isolationBackdrop === 'dark'
                ? styles.stageDark
                : isolationBackdrop === 'white'
                  ? styles.stageWhite
                  : styles.stageChecker
              : '',
          ]
            .filter(Boolean)
            .join(' ')}
          style={{
            width: `${docWidth}px`,
            height: `${docHeight}px`,
            transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})`,
          }}
        >
          <canvas ref={committedCanvasRef} className={styles.canvas} />

          {(liveLassoPath || liveObjectBox || detectedObjects.length > 0 || selectionSvg) && (
            <svg
              className={styles.selectionOverlay}
              viewBox={`0 0 ${docWidth} ${docHeight}`}
              aria-hidden="true"
            >
              {detectedObjects.length > 0 &&
                detectedObjects.map((obj) => {
                  const isHovered = hoveredObjectId === obj.id
                  const badgeScale = 1 / Math.max(0.2, view.scale)
                  return (
                    <g key={obj.id} data-testid={`detected-object-${obj.index}`}>
                      {obj.outlinePath && (
                        <path
                          d={obj.outlinePath}
                          className={
                            isHovered
                              ? styles.detectedObjectFillHovered
                              : styles.detectedObjectFill
                          }
                        />
                      )}
                      <rect
                        x={obj.bounds.x}
                        y={obj.bounds.y}
                        width={obj.bounds.width}
                        height={obj.bounds.height}
                        className={
                          isHovered
                            ? styles.detectedObjectBoxHovered
                            : styles.detectedObjectBox
                        }
                      />
                      <g
                        transform={`translate(${obj.centroid.x}, ${obj.centroid.y}) scale(${badgeScale})`}
                      >
                        <rect
                          x={-13}
                          y={-10}
                          width={26}
                          height={20}
                          rx={10}
                          className={
                            isHovered
                              ? styles.detectedObjectBadgeHovered
                              : styles.detectedObjectBadge
                          }
                        />
                        <text
                          x={0}
                          y={4}
                          textAnchor="middle"
                          className={styles.detectedObjectLabel}
                        >
                          #{obj.index}
                        </text>
                      </g>
                    </g>
                  )
                })}

              {liveObjectBox && liveObjectBox.width > 1 && liveObjectBox.height > 1 && (
                <>
                  <rect
                    x={liveObjectBox.x}
                    y={liveObjectBox.y}
                    width={liveObjectBox.width}
                    height={liveObjectBox.height}
                    className={styles.objectSelectBoxFill}
                  />
                  <rect
                    x={liveObjectBox.x}
                    y={liveObjectBox.y}
                    width={liveObjectBox.width}
                    height={liveObjectBox.height}
                    className={styles.objectSelectBoxStroke}
                  />
                </>
              )}

              {liveLassoPath && (
                <>
                  <polyline points={livePointsAttr} className={styles.lassoBase} />
                  <polyline points={livePointsAttr} className={styles.lassoDash} />
                </>
              )}

              {selectionSvg && (
                <g transform={selectionSvg.transformAttr}>
                  {!selectionSvg.showBox &&
                    (selectionSvg.outlinePath ? (
                      <>
                        <path d={selectionSvg.outlinePath} className={styles.lassoBase} />
                        <path d={selectionSvg.outlinePath} className={styles.lassoDash} />
                      </>
                    ) : (
                      <>
                        <polygon points={selectionSvg.ptsAttr} className={styles.lassoBase} />
                        <polygon points={selectionSvg.ptsAttr} className={styles.lassoDash} />
                      </>
                    ))}
                </g>
              )}

              {selectionSvg?.gizmo && (
                <g data-testid="transform-gizmo">
                  <polygon
                    points={selectionSvg.gizmo.corners.map((c) => `${c.x},${c.y}`).join(' ')}
                    className={styles.transformBoxHalo}
                  />
                  <polygon
                    points={selectionSvg.gizmo.corners.map((c) => `${c.x},${c.y}`).join(' ')}
                    className={styles.transformBox}
                  />

                  <line
                    x1={selectionSvg.gizmo.handles.n.x}
                    y1={selectionSvg.gizmo.handles.n.y}
                    x2={selectionSvg.gizmo.handles.rotate.x}
                    y2={selectionSvg.gizmo.handles.rotate.y}
                    className={styles.transformRotateStem}
                  />
                  <line
                    x1={selectionSvg.gizmo.handles.n.x}
                    y1={selectionSvg.gizmo.handles.n.y}
                    x2={selectionSvg.gizmo.handles.rotate.x}
                    y2={selectionSvg.gizmo.handles.rotate.y}
                    className={styles.transformRotateStemInner}
                  />
                  <circle
                    cx={selectionSvg.gizmo.handles.rotate.x}
                    cy={selectionSvg.gizmo.handles.rotate.y}
                    r={selectionSvg.knobRadius}
                    className={styles.transformRotateKnob}
                    data-handle="rotate"
                  />

                  <line
                    x1={selectionSvg.gizmo.center.x - selectionSvg.pivotArm}
                    y1={selectionSvg.gizmo.center.y}
                    x2={selectionSvg.gizmo.center.x + selectionSvg.pivotArm}
                    y2={selectionSvg.gizmo.center.y}
                    className={styles.transformPivot}
                  />
                  <line
                    x1={selectionSvg.gizmo.center.x}
                    y1={selectionSvg.gizmo.center.y - selectionSvg.pivotArm}
                    x2={selectionSvg.gizmo.center.x}
                    y2={selectionSvg.gizmo.center.y + selectionSvg.pivotArm}
                    className={styles.transformPivot}
                  />

                  {(['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'] as const).map((id) => {
                    const pt = selectionSvg.gizmo!.handles[id]
                    const s = selectionSvg.handleSize
                    return (
                      <rect
                        key={id}
                        x={pt.x - s / 2}
                        y={pt.y - s / 2}
                        width={s}
                        height={s}
                        transform={`rotate(${selectionSvg.gizmo!.angleDeg} ${pt.x} ${pt.y})`}
                        className={styles.transformHandle}
                        data-handle={id}
                      />
                    )
                  })}
                </g>
              )}
            </svg>
          )}

          {selectionSvg?.gizmo && selectionSvg.hudAnchor && (
            <div
              className={styles.transformHud}
              data-testid="transform-hud"
              style={{
                left: `${selectionSvg.hudAnchor.x}px`,
                top: `${selectionSvg.hudAnchor.y}px`,
                transform: `translate(-50%, 0) scale(${1 / Math.max(0.05, view.scale)})`,
                transformOrigin: 'top center',
              }}
            >
              {selectionSvg.hudLabel}
            </div>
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
