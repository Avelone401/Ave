export type PanelId = 'tools' | 'quick-menu' | 'layers' | 'color' | 'selection'

export type PanelMode = 'normal' | 'small' | 'hidden'

export type PanelConfig = {
  id: PanelId
  title: string
  mode: PanelMode
  x: number
  y: number
}

export const DEFAULT_PANELS: Record<PanelId, PanelConfig> = {
  tools: {
    id: 'tools',
    title: 'Araçlar',
    mode: 'normal',
    x: 16,
    y: 16,
  },
  'quick-menu': {
    id: 'quick-menu',
    title: 'Hızlı Menü',
    mode: 'normal',
    x: -1,
    y: -1,
  },
  layers: {
    id: 'layers',
    title: 'Katmanlar',
    mode: 'normal',
    x: -1,
    y: -1,
  },
  color: {
    id: 'color',
    title: 'Renk',
    mode: 'normal',
    x: -1,
    y: -1,
  },
  selection: {
    id: 'selection',
    title: 'Seçim',
    mode: 'normal',
    x: 168,
    y: 16,
  },
}

/** Cycles panel visibility state along Normal -> Small -> Hidden -> Normal. */
export function nextPanelMode(mode: PanelMode): PanelMode {
  if (mode === 'normal') return 'small'
  if (mode === 'small') return 'hidden'
  return 'normal'
}
