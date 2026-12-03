import type { PanelConfig, PanelId } from './panel'

export type WorkspaceSnapshot = {
  panels: Record<PanelId, PanelConfig>
  focusMode: boolean
}

export type WorkspaceState = WorkspaceSnapshot
