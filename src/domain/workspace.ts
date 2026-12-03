import type { HsvColor } from './color'
import type { PanelConfig, PanelId } from './panel'

export type WorkspaceSnapshot = {
  panels: Record<PanelId, PanelConfig>
  focusMode: boolean
  currentColor?: HsvColor
  originalColor?: HsvColor
}

export type WorkspaceState = WorkspaceSnapshot
