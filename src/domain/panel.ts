export type PanelId = string

export type PanelConfig = {
  id: PanelId
  title: string
  isVisible: boolean
  isMinimized: boolean
  x: number
  y: number
  width: number
  height: number
}
