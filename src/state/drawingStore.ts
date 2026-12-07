import { create } from 'zustand'
import {
  DEFAULT_BIT_DEPTH,
  DEFAULT_BRUSH_CONFIG,
  DEFAULT_BRUSH_PRESETS,
  DEFAULT_CANVAS_HEIGHT,
  DEFAULT_CANVAS_WIDTH,
  DEFAULT_DOCUMENT_DPI,
  DEFAULT_DOCUMENT_NAME,
  DEFAULT_ERASER_CONFIG,
  DEFAULT_HSV_COLOR,
  DEFAULT_SELECTION_TRANSFORM,
  clampBrushSize,
  clampCanvasDimension,
  clampDocumentDpi,
  clampHsv,
  computeNextLayerNumber,
  createDefaultLayer,
  hexToHsv,
  hsvToHex,
  isIdentityTransform,
  pushRecentColor,
  sanitizeRecentColors,
  type AutosaveStatus,
  type BitDepth,
  type BlendMode,
  type BrushConfig,
  type BrushKind,
  type CanvasOp,
  type CutoutPayload,
  type DeleteLayerOp,
  type DetectedObject,
  type HsvColor,
  type Layer,
  type LoadedLayerBitmap,
  type MergeDownOp,
  type NewDocumentSpec,
  type SelectionCombineMode,
  type SelectionMode,
  type SelectionState,
  type SelectionTransform,
  type Stroke,
  type Tool,
  type ViewTransform,
  type WandColorMode,
} from '@/domain'

export type IsolationBackdrop = 'checker' | 'white' | 'dark'

const MAX_OPS = 100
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

function cloneDefaultPresets(): Record<BrushKind, BrushConfig> {
  const map = {} as Record<BrushKind, BrushConfig>
  for (const preset of DEFAULT_BRUSH_PRESETS) {
    map[preset.id] = { ...preset.config }
  }
  return map
}

function updateActiveBrushOrEraser(
  state: DrawingState,
  patch: Partial<BrushConfig>,
): Partial<DrawingState> | DrawingState {
  if (state.tool === 'brush') {
    const nextBrush = { ...state.brushConfig, ...patch }
    return {
      brushConfig: nextBrush,
      brushPresets: {
        ...state.brushPresets,
        [state.activeBrushId]: {
          ...state.brushPresets[state.activeBrushId],
          ...patch,
        },
      },
    }
  }
  if (state.tool === 'eraser') {
    return { eraserConfig: { ...state.eraserConfig, ...patch } }
  }
  return state
}

type LoadDocumentPayload = {
  width: number
  height: number
  dpi: number
  layers: Layer[]
  activeLayerId: string
  activeBrushId?: BrushKind
  filePath: string | null
  documentName: string
  layerBitmaps: LoadedLayerBitmap[]
  isDirty?: boolean
}

type DrawingState = {
  ops: CanvasOp[]
  redoStack: CanvasOp[]
  // Operations shifted out of `ops` by the 100-step undo cap, waiting to be
  // baked into per-layer base bitmaps. Plain data — no DOM here.
  pendingBake: CanvasOp[]
  tool: Tool
  activeBrushId: BrushKind
  brushPresets: Record<BrushKind, BrushConfig>
  brushConfig: BrushConfig
  eraserConfig: BrushConfig
  currentColor: HsvColor
  originalColor: HsvColor
  recentColors: string[]
  layers: Layer[]
  activeLayerId: string
  isolatedLayerId: string | null
  isolationBackdrop: IsolationBackdrop
  nextLayerNumber: number
  selection: SelectionState | null
  clipboard: CutoutPayload | null
  view: ViewTransform
  documentWidth: number
  documentHeight: number
  documentDpi: number
  documentBitDepth: BitDepth
  filePath: string | null
  documentName: string
  isDirty: boolean
  contentRevision: number
  autosaveStatus: AutosaveStatus
  lastSavedAt: number | null
  loadedLayerBitmaps: LoadedLayerBitmap[]
  layerThumbnails: Record<string, string>
  fillTolerance: number
  wandTolerance: number
  wandContiguous: boolean
  wandEdgeAware: boolean
  wandColorMode: WandColorMode
  wandDenoise: boolean
  sampleAllLayers: boolean
  selectionCombineMode: SelectionCombineMode
  objectSelectSensitivity: number
  detectedObjects: DetectedObject[]
  sizePreviewVisible: boolean
  sizePreviewToken: number
  // Bumped by reset()/loadDocument() so the canvas layer can notice a fresh
  // document even if it doesn't unmount, and clear state not derived from ops.
  resetToken: number
}

type DrawingActions = {
  setTool: (tool: Tool) => void
  selectBrushPreset: (id: BrushKind) => void
  setToolSize: (size: number) => void
  setToolOpacity: (opacity: number) => void
  setToolSoftness: (softness: number) => void
  setToolPressureEnabled: (enabled: boolean) => void
  setToolStabilizer: (stabilizer: number) => void
  setToolPigmentMix: (enabled: boolean) => void
  setFillTolerance: (tolerance: number) => void
  setWandTolerance: (tolerance: number) => void
  setWandContiguous: (contiguous: boolean) => void
  setWandEdgeAware: (enabled: boolean) => void
  setWandColorMode: (mode: WandColorMode) => void
  setWandDenoise: (enabled: boolean) => void
  setSampleAllLayers: (enabled: boolean) => void
  setSelectionCombineMode: (mode: SelectionCombineMode) => void
  setObjectSelectSensitivity: (sensitivity: number) => void
  setDetectedObjects: (objects: DetectedObject[]) => void
  clearDetectedObjects: () => void
  setLayerThumbnails: (thumbs: Record<string, string>) => void
  hydrateBrushPreset: (id?: BrushKind) => void
  pickColor: (hsv: HsvColor) => void
  pickColorHex: (hex: string) => void
  setCurrentColorChannel: (channel: 'h' | 's' | 'v', value: number) => void
  resetCurrentToOriginal: () => void
  recordRecentColor: (hex: string) => void
  hydrateColors: (
    current?: HsvColor,
    original?: HsvColor,
    recentColors?: unknown,
  ) => void
  setActiveLayer: (id: string) => void
  addLayer: () => string
  deleteLayer: (id: string) => void
  mergeLayerDown: (op: MergeDownOp) => void
  renameLayer: (id: string, name: string) => void
  toggleLayerVisibility: (id: string) => void
  toggleLayerLock: (id: string) => void
  toggleLayerAlphaLock: (id: string) => void
  toggleLayerClippingMask: (id: string) => void
  toggleIsolateLayer: (id: string) => void
  exitLayerIsolation: () => void
  setIsolationBackdrop: (backdrop: IsolationBackdrop) => void
  setLayerOpacity: (id: string, opacity: number) => void
  setLayerBlendMode: (id: string, blendMode: BlendMode) => void
  reorderLayer: (fromIndex: number, toIndex: number) => void
  moveActiveLayer: (delta: -1 | 1) => void
  setSelection: (selection: SelectionState | null) => void
  clearSelection: () => void
  setSelectionMode: (mode: SelectionMode) => void
  updateSelectionTransform: (patch: Partial<SelectionTransform>) => void
  flipSelectionHorizontal: () => void
  setClipboard: (cutout: CutoutPayload | null) => void
  commitOp: (op: CanvasOp) => void
  commitStroke: (stroke: Stroke) => void
  undo: () => void
  redo: () => void
  clearPendingBake: () => void
  setView: (view: ViewTransform) => void
  setSizePreviewVisible: (visible: boolean) => void
  flashSizePreview: () => void
  loadDocument: (payload: LoadDocumentPayload) => void
  clearLoadedLayerBitmaps: () => void
  markDocumentSaved: (filePath: string | null, documentName?: string) => void
  setAutosaveStatus: (status: AutosaveStatus, savedAt?: number) => void
  reset: (spec?: Partial<NewDocumentSpec>) => void
}

export type DrawingStore = DrawingState & DrawingActions

const INITIAL_LAYER = createDefaultLayer(1)

export const useDrawingStore = create<DrawingStore>()((set, get) => ({
  ops: [],
  redoStack: [],
  pendingBake: [],
  tool: 'brush',
  activeBrushId: 'pen',
  brushPresets: cloneDefaultPresets(),
  brushConfig: { ...DEFAULT_BRUSH_CONFIG },
  eraserConfig: { ...DEFAULT_ERASER_CONFIG },
  currentColor: { ...DEFAULT_HSV_COLOR },
  originalColor: { ...DEFAULT_HSV_COLOR },
  recentColors: [],
  layers: [INITIAL_LAYER],
  activeLayerId: INITIAL_LAYER.id,
  isolatedLayerId: null,
  isolationBackdrop: 'checker',
  nextLayerNumber: 2,
  selection: null,
  clipboard: null,
  view: { x: 0, y: 0, scale: 1 },
  documentWidth: DEFAULT_CANVAS_WIDTH,
  documentHeight: DEFAULT_CANVAS_HEIGHT,
  documentDpi: DEFAULT_DOCUMENT_DPI,
  documentBitDepth: DEFAULT_BIT_DEPTH,
  filePath: null,
  documentName: DEFAULT_DOCUMENT_NAME,
  isDirty: false,
  contentRevision: 0,
  autosaveStatus: 'idle',
  lastSavedAt: null,
  loadedLayerBitmaps: [],
  layerThumbnails: {},
  fillTolerance: 24,
  wandTolerance: 15,
  wandContiguous: true,
  wandEdgeAware: true,
  wandColorMode: 'perceptual',
  wandDenoise: false,
  sampleAllLayers: false,
  selectionCombineMode: 'replace',
  objectSelectSensitivity: 50,
  detectedObjects: [],
  sizePreviewVisible: false,
  sizePreviewToken: 0,
  resetToken: 0,

  setTool: (tool) =>
    set((state) => ({
      tool,
      detectedObjects: tool === 'object-select' ? state.detectedObjects : [],
    })),

  selectBrushPreset: (id) =>
    set((state) => {
      const preset = state.brushPresets[id]
      if (!preset) return state
      return {
        activeBrushId: id,
        tool: 'brush',
        brushConfig: { ...preset, color: state.brushConfig.color },
      }
    }),

  setToolSize: (size) =>
    set((state) => {
      if (!Number.isFinite(size) || (state.tool !== 'brush' && state.tool !== 'eraser')) {
        return state
      }
      const clamped = clampBrushSize(size)
      return updateActiveBrushOrEraser(state, { size: clamped })
    }),

  setToolOpacity: (opacity) =>
    set((state) => {
      if (!Number.isFinite(opacity) || (state.tool !== 'brush' && state.tool !== 'eraser')) {
        return state
      }
      return updateActiveBrushOrEraser(state, { opacity: clamp(opacity, 0.01, 1) })
    }),

  setToolSoftness: (softness) =>
    set((state) => {
      if (!Number.isFinite(softness) || (state.tool !== 'brush' && state.tool !== 'eraser')) {
        return state
      }
      return updateActiveBrushOrEraser(state, { softness: clamp(softness, 0, 1) })
    }),

  setToolPressureEnabled: (enabled) =>
    set((state) => {
      if (state.tool !== 'brush' && state.tool !== 'eraser') return state
      return updateActiveBrushOrEraser(state, { pressureEnabled: Boolean(enabled) })
    }),

  setToolStabilizer: (stabilizer) =>
    set((state) => {
      if (!Number.isFinite(stabilizer) || (state.tool !== 'brush' && state.tool !== 'eraser')) {
        return state
      }
      return updateActiveBrushOrEraser(state, { stabilizer: clamp(stabilizer, 0, 1) })
    }),

  setToolPigmentMix: (enabled) =>
    set((state) => {
      if (state.tool !== 'brush') return state
      return updateActiveBrushOrEraser(state, { pigmentMix: Boolean(enabled) })
    }),

  setFillTolerance: (tolerance) =>
    set((state) =>
      Number.isFinite(tolerance) ? { fillTolerance: clamp(Math.round(tolerance), 0, 100) } : state,
    ),

  setWandTolerance: (tolerance) =>
    set((state) =>
      Number.isFinite(tolerance) ? { wandTolerance: clamp(Math.round(tolerance), 0, 100) } : state,
    ),

  setWandContiguous: (contiguous) => set({ wandContiguous: Boolean(contiguous) }),

  setWandEdgeAware: (enabled) => set({ wandEdgeAware: Boolean(enabled) }),

  setWandColorMode: (wandColorMode) => set({ wandColorMode }),

  setWandDenoise: (enabled) => set({ wandDenoise: Boolean(enabled) }),

  setSampleAllLayers: (enabled) => set({ sampleAllLayers: Boolean(enabled) }),

  setSelectionCombineMode: (mode) => set({ selectionCombineMode: mode }),

  setObjectSelectSensitivity: (sensitivity) =>
    set({ objectSelectSensitivity: clamp(Math.round(sensitivity), 0, 100) }),

  setDetectedObjects: (objects) => set({ detectedObjects: objects }),

  clearDetectedObjects: () => set({ detectedObjects: [] }),

  setLayerThumbnails: (thumbs) => set({ layerThumbnails: thumbs }),

  hydrateBrushPreset: (id) =>
    set((state) => {
      if (!id || !state.brushPresets[id]) return state
      const preset = state.brushPresets[id]
      return {
        activeBrushId: id,
        brushConfig: { ...preset, color: state.brushConfig.color },
      }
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

  recordRecentColor: (hex) =>
    set((state) => {
      const next = pushRecentColor(state.recentColors, hex)
      if (
        next.length === state.recentColors.length &&
        next.every((c, idx) => c === state.recentColors[idx])
      ) {
        return state
      }
      return { recentColors: next }
    }),

  hydrateColors: (current, original, recentColors) =>
    set((state) => {
      const nextOriginal = isHsvLike(original)
        ? clampHsv(original)
        : state.originalColor
      const nextCurrent = isHsvLike(current) ? clampHsv(current) : nextOriginal
      const nextRecent =
        recentColors !== undefined
          ? sanitizeRecentColors(recentColors)
          : state.recentColors
      return {
        originalColor: nextOriginal,
        currentColor: nextCurrent,
        recentColors: nextRecent,
        brushConfig: { ...state.brushConfig, color: hsvToHex(nextCurrent) },
      }
    }),

  setActiveLayer: (id) =>
    set((state) => {
      if (!state.layers.some((layer) => layer.id === id)) return state
      return {
        activeLayerId: id,
        isolatedLayerId: state.isolatedLayerId !== null ? id : null,
      }
    }),

  addLayer: () => {
    const state = get()
    const newLayer = createDefaultLayer(state.nextLayerNumber)
    const activeIndex = state.layers.findIndex((l) => l.id === state.activeLayerId)
    const insertAt = activeIndex >= 0 ? activeIndex + 1 : state.layers.length
    const layers = [
      ...state.layers.slice(0, insertAt),
      newLayer,
      ...state.layers.slice(insertAt),
    ]
    set({
      layers,
      activeLayerId: newLayer.id,
      nextLayerNumber: state.nextLayerNumber + 1,
      isDirty: true,
      contentRevision: state.contentRevision + 1,
    })
    return newLayer.id
  },

  deleteLayer: (id) =>
    set((state) => {
      if (state.layers.length <= 1) return state
      const index = state.layers.findIndex((l) => l.id === id)
      if (index === -1) return state

      const removedLayer: Layer = { ...state.layers[index] }
      let clearedChildClippingId: string | undefined
      const layers = state.layers
        .filter((l) => l.id !== id)
        .map((l, idx) => {
          if (idx === 0 && l.clippingMask) {
            clearedChildClippingId = l.id
            return { ...l, clippingMask: false }
          }
          return l
        })

      const activeLayerId =
        state.activeLayerId === id
          ? layers[Math.min(index, layers.length - 1)].id
          : state.activeLayerId

      const deleteOp: DeleteLayerOp = {
        kind: 'delete-layer',
        id: `del-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        layerId: id,
        layer: removedLayer,
        index,
        previousActiveLayerId: state.activeLayerId,
        ...(clearedChildClippingId ? { clearedChildClippingId } : {}),
      }

      const ops = [...state.ops, deleteOp]
      let pendingBake = state.pendingBake
      if (ops.length > MAX_OPS) {
        const baked = ops.shift()
        if (baked) pendingBake = [...pendingBake, baked]
      }

      return {
        layers,
        activeLayerId,
        isolatedLayerId: state.isolatedLayerId === id ? null : state.isolatedLayerId,
        selection: state.selection?.layerId === id ? null : state.selection,
        ops,
        redoStack: [],
        pendingBake,
        isDirty: true,
        contentRevision: state.contentRevision + 1,
      }
    }),

  mergeLayerDown: (op) =>
    set((state) => {
      if (state.layers.length <= 1) return state
      const hasSource = state.layers.some((l) => l.id === op.sourceLayerId)
      const hasTarget = state.layers.some((l) => l.id === op.targetLayerId)
      if (!hasSource || !hasTarget) return state

      const layers = state.layers.filter((l) => l.id !== op.sourceLayerId)
      const ops = [...state.ops, op]
      let pendingBake = state.pendingBake
      if (ops.length > MAX_OPS) {
        const baked = ops.shift()
        if (baked) pendingBake = [...pendingBake, baked]
      }

      return {
        layers,
        activeLayerId: op.targetLayerId,
        isolatedLayerId:
          state.isolatedLayerId === op.sourceLayerId ? null : state.isolatedLayerId,
        selection: null,
        ops,
        redoStack: [],
        pendingBake,
        isDirty: true,
        contentRevision: state.contentRevision + 1,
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
        isDirty: true,
        contentRevision: state.contentRevision + 1,
      }
    }),

  toggleLayerVisibility: (id) =>
    set((state) => ({
      layers: state.layers.map((layer) =>
        layer.id === id ? { ...layer, visible: !layer.visible } : layer,
      ),
      isDirty: true,
      contentRevision: state.contentRevision + 1,
    })),

  toggleLayerLock: (id) =>
    set((state) => ({
      layers: state.layers.map((layer) =>
        layer.id === id ? { ...layer, locked: !layer.locked } : layer,
      ),
      isDirty: true,
      contentRevision: state.contentRevision + 1,
    })),

  toggleLayerAlphaLock: (id) =>
    set((state) => ({
      layers: state.layers.map((layer) =>
        layer.id === id ? { ...layer, alphaLock: !layer.alphaLock } : layer,
      ),
      isDirty: true,
      contentRevision: state.contentRevision + 1,
    })),

  toggleLayerClippingMask: (id) =>
    set((state) => {
      const idx = state.layers.findIndex((layer) => layer.id === id)
      if (idx <= 0) return state
      return {
        layers: state.layers.map((layer) =>
          layer.id === id ? { ...layer, clippingMask: !layer.clippingMask } : layer,
        ),
        isDirty: true,
        contentRevision: state.contentRevision + 1,
      }
    }),

  toggleIsolateLayer: (id) =>
    set((state) => {
      if (!state.layers.some((layer) => layer.id === id)) return state
      if (state.isolatedLayerId === id) {
        return { isolatedLayerId: null }
      }
      return {
        isolatedLayerId: id,
        activeLayerId: id,
      }
    }),

  exitLayerIsolation: () => set({ isolatedLayerId: null }),

  setIsolationBackdrop: (isolationBackdrop) => set({ isolationBackdrop }),

  setLayerOpacity: (id, opacity) =>
    set((state) => {
      if (!Number.isFinite(opacity)) return state
      const clamped = clamp(opacity, 0, 1)
      return {
        layers: state.layers.map((layer) =>
          layer.id === id ? { ...layer, opacity: clamped } : layer,
        ),
        isDirty: true,
        contentRevision: state.contentRevision + 1,
      }
    }),

  setLayerBlendMode: (id, blendMode) =>
    set((state) => ({
      layers: state.layers.map((layer) =>
        layer.id === id ? { ...layer, blendMode } : layer,
      ),
      isDirty: true,
      contentRevision: state.contentRevision + 1,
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
      return {
        layers: layers.map((l, idx) =>
          idx === 0 && l.clippingMask ? { ...l, clippingMask: false } : l,
        ),
        isDirty: true,
        contentRevision: state.contentRevision + 1,
      }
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
      return {
        layers: layers.map((l, idx) =>
          idx === 0 && l.clippingMask ? { ...l, clippingMask: false } : l,
        ),
        isDirty: true,
        contentRevision: state.contentRevision + 1,
      }
    }),

  setSelection: (selection) => set({ selection }),

  clearSelection: () => set({ selection: null }),

  setSelectionMode: (mode) =>
    set((state) => {
      if (!state.selection) return state
      return { selection: { ...state.selection, mode } }
    }),

  updateSelectionTransform: (patch) =>
    set((state) => {
      if (!state.selection) return state
      return {
        selection: {
          ...state.selection,
          transform: { ...state.selection.transform, ...patch },
        },
      }
    }),

  flipSelectionHorizontal: () =>
    set((state) => {
      if (!state.selection) return state
      return {
        selection: {
          ...state.selection,
          transform: {
            ...state.selection.transform,
            scaleX: -state.selection.transform.scaleX,
          },
        },
      }
    }),

  setClipboard: (clipboard) => set({ clipboard }),

  commitOp: (op) =>
    set((state) => {
      const ops = [...state.ops, op]
      let pendingBake = state.pendingBake
      if (ops.length > MAX_OPS) {
        const baked = ops.shift()
        if (baked) pendingBake = [...pendingBake, baked]
      }
      return {
        ops,
        redoStack: [],
        pendingBake,
        isDirty: true,
        contentRevision: state.contentRevision + 1,
      }
    }),

  commitStroke: (stroke) => {
    const store = get()
    store.commitOp({ ...stroke, kind: 'stroke' })
    if (stroke.tool === 'brush') {
      store.recordRecentColor(stroke.brush.color)
    }
  },

  undo: () =>
    set((state) => {
      if (state.selection && !isIdentityTransform(state.selection.transform)) {
        return {
          selection: {
            ...state.selection,
            mode: 'idle',
            transform: { ...DEFAULT_SELECTION_TRANSFORM },
          },
        }
      }
      if (state.ops.length === 0) return state
      const undone = state.ops[state.ops.length - 1]
      const nextOps = state.ops.slice(0, -1)
      const nextRedo = [...state.redoStack, undone]

      if (undone.kind === 'merge-down') {
        const nextLayers = [...state.layers]
        if (!nextLayers.some((l) => l.id === undone.sourceLayerId)) {
          const insertIdx = Math.min(undone.sourceIndex, nextLayers.length)
          nextLayers.splice(insertIdx, 0, { ...undone.sourceLayer })
        }
        return {
          layers: nextLayers,
          activeLayerId: undone.sourceLayerId,
          ops: nextOps,
          redoStack: nextRedo,
          selection: null,
          isDirty: true,
          contentRevision: state.contentRevision + 1,
        }
      }

      if (undone.kind === 'delete-layer') {
        const nextLayers = [...state.layers]
        if (!nextLayers.some((l) => l.id === undone.layerId)) {
          const insertIdx = Math.min(undone.index, nextLayers.length)
          nextLayers.splice(insertIdx, 0, { ...undone.layer })
        }
        const restoredLayers = undone.clearedChildClippingId
          ? nextLayers.map((l, idx) =>
              l.id === undone.clearedChildClippingId && idx > 0
                ? { ...l, clippingMask: true }
                : l,
            )
          : nextLayers
        const activeLayerId = restoredLayers.some((l) => l.id === undone.previousActiveLayerId)
          ? undone.previousActiveLayerId
          : undone.layerId
        return {
          layers: restoredLayers,
          activeLayerId,
          ops: nextOps,
          redoStack: nextRedo,
          selection: null,
          isDirty: true,
          contentRevision: state.contentRevision + 1,
        }
      }

      return {
        ops: nextOps,
        redoStack: nextRedo,
        selection: null,
        isDirty: true,
        contentRevision: state.contentRevision + 1,
      }
    }),

  redo: () =>
    set((state) => {
      if (state.redoStack.length === 0) return state
      const restored = state.redoStack[state.redoStack.length - 1]
      const nextOps = [...state.ops, restored]
      const nextRedo = state.redoStack.slice(0, -1)

      if (restored.kind === 'merge-down') {
        if (state.layers.length > 1 && state.layers.some((l) => l.id === restored.sourceLayerId)) {
          const nextLayers = state.layers.filter((l) => l.id !== restored.sourceLayerId)
          const activeLayerId = nextLayers.some((l) => l.id === restored.targetLayerId)
            ? restored.targetLayerId
            : nextLayers[nextLayers.length - 1].id
          return {
            layers: nextLayers,
            activeLayerId,
            isolatedLayerId:
              state.isolatedLayerId === restored.sourceLayerId ? null : state.isolatedLayerId,
            ops: nextOps,
            redoStack: nextRedo,
            selection: null,
            isDirty: true,
            contentRevision: state.contentRevision + 1,
          }
        }
      }

      if (restored.kind === 'delete-layer') {
        const delIdx = state.layers.findIndex((l) => l.id === restored.layerId)
        if (delIdx !== -1 && state.layers.length > 1) {
          const nextLayers = state.layers
            .filter((l) => l.id !== restored.layerId)
            .map((l, idx) => (idx === 0 && l.clippingMask ? { ...l, clippingMask: false } : l))
          const activeLayerId =
            state.activeLayerId === restored.layerId
              ? nextLayers[Math.min(delIdx, nextLayers.length - 1)].id
              : state.activeLayerId
          return {
            layers: nextLayers,
            activeLayerId,
            isolatedLayerId:
              state.isolatedLayerId === restored.layerId ? null : state.isolatedLayerId,
            ops: nextOps,
            redoStack: nextRedo,
            selection: null,
            isDirty: true,
            contentRevision: state.contentRevision + 1,
          }
        }
      }

      return {
        ops: nextOps,
        redoStack: nextRedo,
        selection: null,
        isDirty: true,
        contentRevision: state.contentRevision + 1,
      }
    }),

  clearPendingBake: () => set({ pendingBake: [] }),

  setView: (view) =>
    set({ view: { ...view, scale: clamp(view.scale, MIN_SCALE, MAX_SCALE) } }),

  setSizePreviewVisible: (visible) => set({ sizePreviewVisible: visible }),

  flashSizePreview: () =>
    set((state) =>
      state.tool !== 'brush' && state.tool !== 'eraser'
        ? state
        : {
            sizePreviewVisible: true,
            sizePreviewToken: state.sizePreviewToken + 1,
          },
    ),

  loadDocument: (payload) =>
    set((state) => {
      const nextBrushId =
        payload.activeBrushId && state.brushPresets[payload.activeBrushId]
          ? payload.activeBrushId
          : state.activeBrushId
      const nextPreset = state.brushPresets[nextBrushId]
      const fallbackLayer = createDefaultLayer(1)
      const layers = payload.layers.length > 0 ? payload.layers : [fallbackLayer]
      const activeLayerId = layers.some((layer) => layer.id === payload.activeLayerId)
        ? payload.activeLayerId
        : layers[layers.length - 1].id

      return {
        ops: [],
        redoStack: [],
        pendingBake: [],
        selection: null,
        activeBrushId: nextBrushId,
        brushConfig: nextPreset
          ? { ...nextPreset, color: state.brushConfig.color }
          : state.brushConfig,
        documentWidth: payload.width,
        documentHeight: payload.height,
        documentDpi: payload.dpi,
        layers,
        activeLayerId,
        isolatedLayerId: null,
        nextLayerNumber: computeNextLayerNumber(layers),
        loadedLayerBitmaps: payload.layerBitmaps,
        filePath: payload.filePath,
        documentName: payload.documentName,
        isDirty: payload.isDirty ?? false,
        contentRevision: payload.isDirty ? 1 : 0,
        autosaveStatus: 'idle',
        lastSavedAt: null,
        layerThumbnails: {},
        sizePreviewVisible: false,
        resetToken: state.resetToken + 1,
      }
    }),

  clearLoadedLayerBitmaps: () => set({ loadedLayerBitmaps: [] }),

  markDocumentSaved: (filePath, documentName) =>
    set((state) => ({
      filePath,
      documentName: documentName ?? state.documentName,
      isDirty: false,
      autosaveStatus: 'saved',
      lastSavedAt: Date.now(),
    })),

  setAutosaveStatus: (status, savedAt) =>
    set((state) => ({
      autosaveStatus: status,
      lastSavedAt: savedAt ?? state.lastSavedAt,
    })),

  reset: (spec) =>
    set((state) => {
      const freshLayer = createDefaultLayer(1)
      const nextW = spec?.width !== undefined ? clampCanvasDimension(spec.width) : DEFAULT_CANVAS_WIDTH
      const nextH = spec?.height !== undefined ? clampCanvasDimension(spec.height) : DEFAULT_CANVAS_HEIGHT
      const nextDpi = spec?.dpi !== undefined ? clampDocumentDpi(spec.dpi) : DEFAULT_DOCUMENT_DPI
      const nextBitDepth: BitDepth = spec?.bitDepth === 16 ? 16 : DEFAULT_BIT_DEPTH
      const nextName = spec?.documentName?.trim() || DEFAULT_DOCUMENT_NAME
      return {
        ops: [],
        redoStack: [],
        pendingBake: [],
        tool: 'brush',
        layers: [freshLayer],
        activeLayerId: freshLayer.id,
        isolatedLayerId: null,
        nextLayerNumber: 2,
        selection: null,
        documentWidth: nextW,
        documentHeight: nextH,
        documentDpi: nextDpi,
        documentBitDepth: nextBitDepth,
        filePath: null,
        documentName: nextName,
        isDirty: false,
        contentRevision: 0,
        autosaveStatus: 'idle',
        lastSavedAt: null,
        loadedLayerBitmaps: [],
        layerThumbnails: {},
        sizePreviewVisible: false,
        resetToken: state.resetToken + 1,
      }
    }),
}))
