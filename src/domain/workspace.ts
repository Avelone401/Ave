import type { HsvColor } from './color'
import type { NewDocumentSpec } from './document'
import type { PanelConfig, PanelId } from './panel'
import type { BrushKind } from './stroke'

export type WorkspaceSnapshot = {
  panels: Record<PanelId, PanelConfig>
  focusMode: boolean
  currentColor?: HsvColor
  originalColor?: HsvColor
  activeBrushId?: BrushKind
  lastNewDocument?: NewDocumentSpec
}

export type WorkspaceState = WorkspaceSnapshot
