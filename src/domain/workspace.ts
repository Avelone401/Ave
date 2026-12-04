import type { HsvColor } from './color'
import type { NewDocumentSpec } from './document'
import type { PanelConfig, PanelId } from './panel'
import type { BrushKind } from './stroke'

export type EffectsStudioLayout = {
  sidebarWidth?: number
  inspectorWidth?: number
  categoryHeight?: number
  modalWidth?: number
  modalHeight?: number
}

export type WorkspaceSnapshot = {
  panels: Record<PanelId, PanelConfig>
  focusMode: boolean
  currentColor?: HsvColor
  originalColor?: HsvColor
  recentColors?: string[]
  activeBrushId?: BrushKind
  lastNewDocument?: NewDocumentSpec
  favoriteEffectIds?: string[]
  recentEffectIds?: string[]
  effectsStudioLayout?: EffectsStudioLayout
}

export type WorkspaceState = WorkspaceSnapshot
