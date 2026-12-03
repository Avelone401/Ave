import type { HsvColor } from './color'
import type { PanelConfig, PanelId } from './panel'
import type { BrushKind } from './stroke'

export type WorkspaceSnapshot = {
  panels: Record<PanelId, PanelConfig>
  focusMode: boolean
  currentColor?: HsvColor
  originalColor?: HsvColor
  activeBrushId?: BrushKind
}

export type WorkspaceState = WorkspaceSnapshot
