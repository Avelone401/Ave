import { create } from 'zustand'
import {
  DEFAULT_BRUSH_CONFIG,
  DEFAULT_ERASER_CONFIG,
  clampBrushSize,
} from '@/domain'
import type { BrushConfig, Stroke, Tool, ViewTransform } from '@/domain'

const MAX_STROKES = 100
const MIN_SCALE = 0.1
const MAX_SCALE = 8

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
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
  view: ViewTransform
  // Bumped by reset() so the canvas layer can notice a fresh document even if
  // it doesn't unmount, and clear state (base bitmap, fit) that isn't derived
  // from strokes/redoStack/pendingBake.
  resetToken: number
}

type DrawingActions = {
  setTool: (tool: Tool) => void
  setToolSize: (size: number) => void
  commitStroke: (stroke: Stroke) => void
  undo: () => void
  redo: () => void
  clearPendingBake: () => void
  setView: (view: ViewTransform) => void
  reset: () => void
}

export type DrawingStore = DrawingState & DrawingActions

export const useDrawingStore = create<DrawingStore>()((set) => ({
  strokes: [],
  redoStack: [],
  pendingBake: [],
  tool: 'brush',
  brushConfig: { ...DEFAULT_BRUSH_CONFIG },
  eraserConfig: { ...DEFAULT_ERASER_CONFIG },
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
    set((state) => ({
      strokes: [],
      redoStack: [],
      pendingBake: [],
      tool: 'brush',
      resetToken: state.resetToken + 1,
    })),
}))
