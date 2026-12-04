import { create } from 'zustand'
import {
  DEFAULT_PANELS,
  nextPanelMode,
  type EffectsStudioLayout,
  type PanelConfig,
  type PanelId,
  type PanelMode,
  type WorkspaceSnapshot,
  type WorkspaceState,
} from '@/domain'

const MAX_RECENT_EFFECTS = 20

function clampLayoutNum(
  value: unknown,
  min: number,
  max: number,
): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined
  return Math.round(Math.min(max, Math.max(min, value)))
}

function sanitizeEffectsLayout(raw: unknown): EffectsStudioLayout {
  if (!raw || typeof raw !== 'object') return {}
  const src = raw as Partial<EffectsStudioLayout>
  const out: EffectsStudioLayout = {}
  const sw = clampLayoutNum(src.sidebarWidth, 200, 460)
  const iw = clampLayoutNum(src.inspectorWidth, 200, 440)
  const ch = clampLayoutNum(src.categoryHeight, 54, 240)
  const mw = clampLayoutNum(src.modalWidth, 760, 1600)
  const mh = clampLayoutNum(src.modalHeight, 520, 1100)
  if (sw !== undefined) out.sidebarWidth = sw
  if (iw !== undefined) out.inspectorWidth = iw
  if (ch !== undefined) out.categoryHeight = ch
  if (mw !== undefined) out.modalWidth = mw
  if (mh !== undefined) out.modalHeight = mh
  return out
}

function sanitizeIdList(raw: unknown, maxLen?: number): string[] {
  if (!Array.isArray(raw)) return []
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of raw) {
    if (typeof item !== 'string' || !item || seen.has(item)) continue
    seen.add(item)
    out.push(item)
    if (maxLen !== undefined && out.length >= maxLen) break
  }
  return out
}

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
  toggleFavoriteEffect: (effectId: string) => void
  recordRecentEffect: (effectId: string) => void
  setEffectsStudioLayout: (patch: Partial<EffectsStudioLayout>) => void
  resetEffectsStudioLayout: () => void
  hydrateWorkspace: (snapshot: Partial<WorkspaceSnapshot>) => void
  resetWorkspaceLayout: () => void
}

export type WorkspaceStore = WorkspaceState & {
  favoriteEffectIds: string[]
  recentEffectIds: string[]
  effectsStudioLayout: EffectsStudioLayout
} & WorkspaceActions

export const useWorkspaceStore = create<WorkspaceStore>()((set) => ({
  panels: cloneDefaultPanels(),
  focusMode: false,
  favoriteEffectIds: [],
  recentEffectIds: [],
  effectsStudioLayout: {},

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

  toggleFavoriteEffect: (effectId) =>
    set((state) => {
      if (!effectId) return state
      const exists = state.favoriteEffectIds.includes(effectId)
      return {
        favoriteEffectIds: exists
          ? state.favoriteEffectIds.filter((id) => id !== effectId)
          : [effectId, ...state.favoriteEffectIds],
      }
    }),

  recordRecentEffect: (effectId) =>
    set((state) => {
      if (!effectId) return state
      const next = [
        effectId,
        ...state.recentEffectIds.filter((id) => id !== effectId),
      ].slice(0, MAX_RECENT_EFFECTS)
      return { recentEffectIds: next }
    }),

  setEffectsStudioLayout: (patch) =>
    set((state) => ({
      effectsStudioLayout: sanitizeEffectsLayout({
        ...state.effectsStudioLayout,
        ...patch,
      }),
    })),

  resetEffectsStudioLayout: () => set({ effectsStudioLayout: {} }),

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
        favoriteEffectIds: Array.isArray(snapshot.favoriteEffectIds)
          ? sanitizeIdList(snapshot.favoriteEffectIds)
          : state.favoriteEffectIds,
        recentEffectIds: Array.isArray(snapshot.recentEffectIds)
          ? sanitizeIdList(snapshot.recentEffectIds, MAX_RECENT_EFFECTS)
          : state.recentEffectIds,
        effectsStudioLayout: snapshot.effectsStudioLayout
          ? sanitizeEffectsLayout(snapshot.effectsStudioLayout)
          : state.effectsStudioLayout,
      }
    }),

  resetWorkspaceLayout: () =>
    set({
      panels: cloneDefaultPanels(),
      focusMode: false,
    }),
}))
