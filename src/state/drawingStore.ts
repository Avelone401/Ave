import { create } from 'zustand'
import {
  DEFAULT_BRUSH_CONFIG,
  DEFAULT_ERASER_CONFIG,
  DEFAULT_HSV_COLOR,
  clampBrushSize,
  clampHsv,
  createDefaultLayer,
  hexToHsv,
  hsvToHex,
  type BlendMode,
  type BrushConfig,
  type HsvColor,
  type Layer,
  type Stroke,
  type Tool,
  type ViewTransform,
} from '@/domain'

const MAX_STROKES = 100
const MIN_SCALE = 0.1
const MAX_SCALE = 8

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

function isHsvLike(value: unknown): value is HsvColor {
  if (!value || typeof value !== 'object') return false
  const candidate = value as Partial<HsvColor>
  return (
    typeof candidate.h === 'number' &&
    typeof candidate.s === 'number' &&
    typeof candidate.v === 'number'
  )
}

type DrawingState = {
  strokes: Stroke[]
  redoStack: Stroke[]
  // Strokes shifted out of `strokes` by the 100-stroke cap, waiting for the
  // canvas layer to bake them into its base bitmap. Plain data — no DOM here.
  pendingBake: Stroke[]
  tool: Tool
  brushConfig: BrushConfig
  eraserConfig: BrushConfig
  currentColor: HsvColor
  originalColor: HsvColor
  layers: Layer[]
  activeLayerId: string
  nextLayerNumber: number
  view: ViewTransform
  // Bumped by reset() so the canvas layer can notice a fresh document even if
  // it doesn't unmount, and clear state (base bitmaps, fit) that isn't derived
  // from strokes/redoStack/pendingBake.
  resetToken: number
}

type DrawingActions = {
  setTool: (tool: Tool) => void
  setToolSize: (size: number) => void
  pickColor: (hsv: HsvColor) => void
  pickColorHex: (hex: string) => void
  setCurrentColorChannel: (channel: 'h' | 's' | 'v', value: number) => void
  resetCurrentToOriginal: () => void
  hydrateColors: (current?: HsvColor, original?: HsvColor) => void
  setActiveLayer: (id: string) => void
  addLayer: () => void
  deleteLayer: (id: string) => void
  renameLayer: (id: string, name: string) => void
  toggleLayerVisibility: (id: string) => void
  toggleLayerLock: (id: string) => void
  setLayerOpacity: (id: string, opacity: number) => void
  setLayerBlendMode: (id: string, blendMode: BlendMode) => void
  reorderLayer: (fromIndex: number, toIndex: number) => void
  moveActiveLayer: (delta: -1 | 1) => void
  commitStroke: (stroke: Stroke) => void
  undo: () => void
  redo: () => void
  clearPendingBake: () => void
  setView: (view: ViewTransform) => void
  reset: () => void
}

export type DrawingStore = DrawingState & DrawingActions

const INITIAL_LAYER = createDefaultLayer(1)

export const useDrawingStore = create<DrawingStore>()((set) => ({
  strokes: [],
  redoStack: [],
  pendingBake: [],
  tool: 'brush',
  brushConfig: { ...DEFAULT_BRUSH_CONFIG },
  eraserConfig: { ...DEFAULT_ERASER_CONFIG },
  currentColor: { ...DEFAULT_HSV_COLOR },
  originalColor: { ...DEFAULT_HSV_COLOR },
  layers: [INITIAL_LAYER],
  activeLayerId: INITIAL_LAYER.id,
  nextLayerNumber: 2,
  view: { x: 0, y: 0, scale: 1 },
  resetToken: 0,

  setTool: (tool) => set({ tool }),

  setToolSize: (size) =>
    set((state) => {
      if (!Number.isFinite(size)) return state
      const clamped = clampBrushSize(size)
      if (state.tool === 'brush') {
        return { brushConfig: { ...state.brushConfig, size: clamped } }
      }
      return { eraserConfig: { ...state.eraserConfig, size: clamped } }
    }),

  pickColor: (hsv) =>
    set((state) => {
      const clamped = clampHsv(hsv)
      const hex = hsvToHex(clamped)
      return {
        currentColor: { ...clamped },
        originalColor: { ...clamped },
        brushConfig: { ...state.brushConfig, color: hex },
      }
    }),

  pickColorHex: (hex) =>
    set((state) => {
      const hsv = hexToHsv(hex)
      const normalizedHex = hsvToHex(hsv)
      return {
        currentColor: { ...hsv },
        originalColor: { ...hsv },
        brushConfig: { ...state.brushConfig, color: normalizedHex },
      }
    }),

  setCurrentColorChannel: (channel, value) =>
    set((state) => {
      if (!Number.isFinite(value)) return state
      const nextCurrent = clampHsv({
        ...state.currentColor,
        [channel]: value,
      })
      return {
        currentColor: nextCurrent,
        brushConfig: { ...state.brushConfig, color: hsvToHex(nextCurrent) },
      }
    }),

  resetCurrentToOriginal: () =>
    set((state) => ({
      currentColor: { ...state.originalColor },
      brushConfig: { ...state.brushConfig, color: hsvToHex(state.originalColor) },
    })),

  hydrateColors: (current, original) =>
    set((state) => {
      const nextOriginal = isHsvLike(original)
        ? clampHsv(original)
        : state.originalColor
      const nextCurrent = isHsvLike(current) ? clampHsv(current) : nextOriginal
      return {
        originalColor: nextOriginal,
        currentColor: nextCurrent,
        brushConfig: { ...state.brushConfig, color: hsvToHex(nextCurrent) },
      }
    }),

  setActiveLayer: (id) =>
    set((state) => {
      if (!state.layers.some((layer) => layer.id === id)) return state
      return { activeLayerId: id }
    }),

  addLayer: () =>
    set((state) => {
      const newLayer = createDefaultLayer(state.nextLayerNumber)
      const activeIndex = state.layers.findIndex((l) => l.id === state.activeLayerId)
      const insertAt = activeIndex >= 0 ? activeIndex + 1 : state.layers.length
      const layers = [
        ...state.layers.slice(0, insertAt),
        newLayer,
        ...state.layers.slice(insertAt),
      ]
      return {
        layers,
        activeLayerId: newLayer.id,
        nextLayerNumber: state.nextLayerNumber + 1,
      }
    }),

  deleteLayer: (id) =>
    set((state) => {
      if (state.layers.length <= 1) return state
      const index = state.layers.findIndex((l) => l.id === id)
      if (index === -1) return state
      const layers = state.layers.filter((l) => l.id !== id)
      const activeLayerId =
        state.activeLayerId === id
          ? layers[Math.min(index, layers.length - 1)].id
          : state.activeLayerId
      return {
        layers,
        activeLayerId,
        strokes: state.strokes.filter((s) => s.layerId !== id),
        redoStack: state.redoStack.filter((s) => s.layerId !== id),
        pendingBake: state.pendingBake.filter((s) => s.layerId !== id),
      }
    }),

  renameLayer: (id, name) =>
    set((state) => {
      const trimmed = name.trim()
      if (!trimmed) return state
      return {
        layers: state.layers.map((layer) =>
          layer.id === id ? { ...layer, name: trimmed } : layer,
        ),
      }
    }),

  toggleLayerVisibility: (id) =>
    set((state) => ({
      layers: state.layers.map((layer) =>
        layer.id === id ? { ...layer, visible: !layer.visible } : layer,
      ),
    })),

  toggleLayerLock: (id) =>
    set((state) => ({
      layers: state.layers.map((layer) =>
        layer.id === id ? { ...layer, locked: !layer.locked } : layer,
      ),
    })),

  setLayerOpacity: (id, opacity) =>
    set((state) => {
      if (!Number.isFinite(opacity)) return state
      const clamped = clamp(opacity, 0, 1)
      return {
        layers: state.layers.map((layer) =>
          layer.id === id ? { ...layer, opacity: clamped } : layer,
        ),
      }
    }),

  setLayerBlendMode: (id, blendMode) =>
    set((state) => ({
      layers: state.layers.map((layer) =>
        layer.id === id ? { ...layer, blendMode } : layer,
      ),
    })),

  reorderLayer: (fromIndex, toIndex) =>
    set((state) => {
      const maxIndex = state.layers.length - 1
      if (fromIndex < 0 || fromIndex > maxIndex || toIndex < 0 || toIndex > maxIndex) {
        return state
      }
      if (fromIndex === toIndex) return state
      const layers = [...state.layers]
      const [moved] = layers.splice(fromIndex, 1)
      layers.splice(toIndex, 0, moved)
      return { layers }
    }),

  moveActiveLayer: (delta) =>
    set((state) => {
      const index = state.layers.findIndex((l) => l.id === state.activeLayerId)
      if (index === -1) return state
      const target = index + delta
      if (target < 0 || target >= state.layers.length) return state
      const layers = [...state.layers]
      const [moved] = layers.splice(index, 1)
      layers.splice(target, 0, moved)
      return { layers }
    }),

  commitStroke: (stroke) =>
    set((state) => {
      const strokes = [...state.strokes, stroke]
      let pendingBake = state.pendingBake
      if (strokes.length > MAX_STROKES) {
        const baked = strokes.shift()
        if (baked) pendingBake = [...pendingBake, baked]
      }
      return { strokes, redoStack: [], pendingBake }
    }),

  undo: () =>
    set((state) => {
      if (state.strokes.length === 0) return state
      const undone = state.strokes[state.strokes.length - 1]
      return {
        strokes: state.strokes.slice(0, -1),
        redoStack: [...state.redoStack, undone],
      }
    }),

  redo: () =>
    set((state) => {
      if (state.redoStack.length === 0) return state
      const restored = state.redoStack[state.redoStack.length - 1]
      return {
        strokes: [...state.strokes, restored],
        redoStack: state.redoStack.slice(0, -1),
      }
    }),

  clearPendingBake: () => set({ pendingBake: [] }),

  setView: (view) =>
    set({ view: { ...view, scale: clamp(view.scale, MIN_SCALE, MAX_SCALE) } }),

  reset: () =>
    set((state) => {
      const freshLayer = createDefaultLayer(1)
      return {
        strokes: [],
        redoStack: [],
        pendingBake: [],
        tool: 'brush',
        layers: [freshLayer],
        activeLayerId: freshLayer.id,
        nextLayerNumber: 2,
        resetToken: state.resetToken + 1,
      }
    }),
}))
