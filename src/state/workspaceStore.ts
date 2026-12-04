import { create } from 'zustand'
import {
  DEFAULT_PANELS,
  nextPanelMode,
  type PanelConfig,
  type PanelId,
  type PanelMode,
  type WorkspaceSnapshot,
  type WorkspaceState,
} from '@/domain'

const PANEL_IDS: PanelId[] = [
  'tools',
  'quick-menu',
  'layers',
  'color',
  'selection',
  'brushes',
]

function cloneDefaultPanels(): Record<PanelId, PanelConfig> {
  return {
    tools: { ...DEFAULT_PANELS.tools },
    'quick-menu': { ...DEFAULT_PANELS['quick-menu'] },
    layers: { ...DEFAULT_PANELS.layers },
    color: { ...DEFAULT_PANELS.color },
    selection: { ...DEFAULT_PANELS.selection },
    brushes: { ...DEFAULT_PANELS.brushes },
  }
}

function isValidMode(value: unknown): value is PanelMode {
  return value === 'normal' || value === 'small' || value === 'hidden'
}

function clampCoord(value: unknown, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  const rounded = Math.round(value)
  return rounded < 0 ? -1 : rounded
}

function clampSize(value: unknown): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return undefined
  return Math.round(value)
}

type WorkspaceActions = {
  cyclePanelMode: (id: PanelId) => void
  setPanelMode: (id: PanelId, mode: PanelMode) => void
  togglePanelVisible: (id: PanelId) => void
  movePanel: (id: PanelId, x: number, y: number) => void
  resizePanel: (id: PanelId, width?: number, height?: number) => void
  setFocusMode: (enabled: boolean) => void
  toggleFocusMode: () => void
  hydrateWorkspace: (snapshot: Partial<WorkspaceSnapshot>) => void
  resetWorkspaceLayout: () => void
}

export type WorkspaceStore = WorkspaceState & WorkspaceActions

export const useWorkspaceStore = create<WorkspaceStore>()((set) => ({
  panels: cloneDefaultPanels(),
  focusMode: false,

  cyclePanelMode: (id) =>
    set((state) => {
      const panel = state.panels[id]
      if (!panel) return state
      return {
        panels: {
          ...state.panels,
          [id]: { ...panel, mode: nextPanelMode(panel.mode) },
        },
      }
    }),

  setPanelMode: (id, mode) =>
    set((state) => {
      const panel = state.panels[id]
      if (!panel) return state
      return {
        panels: {
          ...state.panels,
          [id]: { ...panel, mode },
        },
      }
    }),

  togglePanelVisible: (id) =>
    set((state) => {
      const panel = state.panels[id]
      if (!panel) return state
      const nextMode: PanelMode = panel.mode === 'hidden' ? 'normal' : 'hidden'
      return {
        panels: {
          ...state.panels,
          [id]: { ...panel, mode: nextMode },
        },
      }
    }),

  movePanel: (id, x, y) =>
    set((state) => {
      const panel = state.panels[id]
      if (!panel || !Number.isFinite(x) || !Number.isFinite(y)) return state
      return {
        panels: {
          ...state.panels,
          [id]: {
            ...panel,
            x: Math.max(0, Math.round(x)),
            y: Math.max(0, Math.round(y)),
          },
        },
      }
    }),

  resizePanel: (id, width, height) =>
    set((state) => {
      const panel = state.panels[id]
      if (!panel) return state
      return {
        panels: {
          ...state.panels,
          [id]: {
            ...panel,
            width: clampSize(width),
            height: clampSize(height),
          },
        },
      }
    }),

  setFocusMode: (enabled) => set({ focusMode: Boolean(enabled) }),

  toggleFocusMode: () => set((state) => ({ focusMode: !state.focusMode })),

  hydrateWorkspace: (snapshot) =>
    set((state) => {
      const nextPanels = cloneDefaultPanels()
      const rawPanels = snapshot.panels
      if (rawPanels && typeof rawPanels === 'object') {
        for (const id of PANEL_IDS) {
          const candidate = rawPanels[id]
          if (!candidate || typeof candidate !== 'object') continue
          const base = nextPanels[id]
          nextPanels[id] = {
            ...base,
            mode: isValidMode(candidate.mode) ? candidate.mode : base.mode,
            x: clampCoord(candidate.x, base.x),
            y: clampCoord(candidate.y, base.y),
            width: clampSize(candidate.width),
            height: clampSize(candidate.height),
          }
        }
      }
      if (
        nextPanels.tools.x === 16 &&
        nextPanels.tools.y === 16 &&
        nextPanels.brushes.x === 16 &&
        (nextPanels.brushes.y === 228 ||
          nextPanels.brushes.y === 296 ||
          nextPanels.brushes.y === 340 ||
          nextPanels.brushes.y === 376)
      ) {
        nextPanels.brushes.y = DEFAULT_PANELS.brushes.y
      }
      return {
        panels: nextPanels,
        focusMode:
          typeof snapshot.focusMode === 'boolean' ? snapshot.focusMode : state.focusMode,
      }
    }),

  resetWorkspaceLayout: () =>
    set({
      panels: cloneDefaultPanels(),
      focusMode: false,
    }),
}))
