export type BlendMode = 'normal' | 'multiply'

export interface Layer {
  id: string
  name: string
  visible: boolean
  locked: boolean
  alphaLock?: boolean
  clippingMask?: boolean
  opacity: number // 0..1
  blendMode: BlendMode
}

export function createDefaultLayer(index = 1): Layer {
  return {
    id:
      index === 1
        ? 'layer-1'
        : `layer-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: `Katman ${index}`,
    visible: true,
    locked: false,
    alphaLock: false,
    clippingMask: false,
    opacity: 1,
    blendMode: 'normal',
  }
}
