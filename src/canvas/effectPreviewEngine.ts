import {
  compositeEffectWithSelection,
  mixRgbaBuffers,
  runLocalEffect,
  serializeGmicArgs,
  type EffectDefinition,
  type EffectEngine,
  type EffectParamValues,
  type LocalParamMap,
  type SelectionMask,
} from '@/domain'
import { runGmicFilter } from '@/platform/files'
import type { CapturedEffectTarget } from './CanvasSurface'

const MAX_PROXY_DIMENSION = 512
const MAX_CACHE_ENTRIES = 24

export type EffectPreviewResult = {
  width: number
  height: number
  originalPixels: Uint8ClampedArray
  filteredPixels: Uint8ClampedArray
  durationMs: number
  engineUsed: EffectEngine
  fromCache: boolean
}

function downscaleRgba(
  pixels: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
): Uint8ClampedArray {
  if (srcW === dstW && srcH === dstH) {
    return new Uint8ClampedArray(pixels)
  }
  const srcCanvas = document.createElement('canvas')
  srcCanvas.width = srcW
  srcCanvas.height = srcH
  const srcCtx = srcCanvas.getContext('2d')
  if (srcCtx) {
    srcCtx.putImageData(new ImageData(new Uint8ClampedArray(pixels), srcW, srcH), 0, 0)
  }

  const dstCanvas = document.createElement('canvas')
  dstCanvas.width = dstW
  dstCanvas.height = dstH
  const dstCtx = dstCanvas.getContext('2d')
  let result = new Uint8ClampedArray(dstW * dstH * 4)
  if (dstCtx) {
    dstCtx.imageSmoothingEnabled = true
    dstCtx.imageSmoothingQuality = 'high'
    dstCtx.drawImage(srcCanvas, 0, 0, dstW, dstH)
    result = new Uint8ClampedArray(dstCtx.getImageData(0, 0, dstW, dstH).data)
  }
  srcCanvas.width = 0
  srcCanvas.height = 0
  dstCanvas.width = 0
  dstCanvas.height = 0
  return result
}

function downscaleSelectionMask(
  mask: SelectionMask | null,
  srcW: number,
  srcH: number,
  dstW: number,
  dstH: number,
): SelectionMask | null {
  if (!mask) return null
  if (srcW === dstW && srcH === dstH) return mask
  const sx = dstW / srcW
  const sy = dstH / srcH
  const out = new Uint8Array(dstW * dstH)
  for (let y = 0; y < dstH; y++) {
    const oy = Math.min(srcH - 1, Math.floor(y / sy))
    const localY = oy - mask.y
    if (localY < 0 || localY >= mask.height) continue
    for (let x = 0; x < dstW; x++) {
      const ox = Math.min(srcW - 1, Math.floor(x / sx))
      const localX = ox - mask.x
      if (localX < 0 || localX >= mask.width) continue
      out[y * dstW + x] = mask.data[localY * mask.width + localX]
    }
  }
  return {
    x: 0,
    y: 0,
    width: dstW,
    height: dstH,
    data: out,
  }
}

function toLocalParams(values: EffectParamValues): LocalParamMap {
  const out: LocalParamMap = {}
  for (const [k, v] of Object.entries(values)) {
    if (
      typeof v === 'number' ||
      typeof v === 'boolean' ||
      typeof v === 'string' ||
      (typeof v === 'object' && v !== null && 'x' in v && 'y' in v)
    ) {
      out[k] = v
    }
  }
  return out
}

function buildCacheKey(effect: EffectDefinition, values: EffectParamValues): string {
  if (effect.engine === 'gmic') {
    return `${effect.id}::${serializeGmicArgs(effect, values)}`
  }
  const ordered = effect.params
    .filter((p) => p.kind !== 'separator')
    .map((p) => `${p.id}=${JSON.stringify(values[p.id] ?? '')}`)
    .join('&')
  return `${effect.id}::${ordered}`
}

/**
 * Custom proxy + LRU + cancellable preview & full-res effect engine for Ave.
 */
export class EffectPreviewEngine {
  readonly target: CapturedEffectTarget
  readonly proxyWidth: number
  readonly proxyHeight: number
  readonly proxyOriginalPixels: Uint8ClampedArray
  readonly proxySelectionMask: SelectionMask | null

  private cache = new Map<string, Uint8ClampedArray>()

  constructor(target: CapturedEffectTarget) {
    this.target = target
    const maxDim = Math.max(target.width, target.height)
    const scale = maxDim > MAX_PROXY_DIMENSION ? MAX_PROXY_DIMENSION / maxDim : 1
    this.proxyWidth = Math.max(1, Math.round(target.width * scale))
    this.proxyHeight = Math.max(1, Math.round(target.height * scale))
    this.proxyOriginalPixels = downscaleRgba(
      target.pixels,
      target.width,
      target.height,
      this.proxyWidth,
      this.proxyHeight,
    )
    this.proxySelectionMask = downscaleSelectionMask(
      target.selectionMask,
      target.width,
      target.height,
      this.proxyWidth,
      this.proxyHeight,
    )
  }

  private setCache(key: string, pixels: Uint8ClampedArray) {
    if (this.cache.has(key)) {
      this.cache.delete(key)
    } else if (this.cache.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = this.cache.keys().next().value
      if (oldestKey !== undefined) {
        this.cache.delete(oldestKey)
      }
    }
    this.cache.set(key, pixels)
  }

  private applyMixAndMask(
    original: Uint8ClampedArray,
    rawFiltered: Uint8ClampedArray,
    width: number,
    height: number,
    mix: number,
    mask: SelectionMask | null,
  ): Uint8ClampedArray {
    const mixed = mixRgbaBuffers(original, rawFiltered, mix, false)
    if (!mask) return mixed
    return compositeEffectWithSelection(original, mixed, width, height, mask)
  }

  hasCachedPreview(effect: EffectDefinition, values: EffectParamValues): boolean {
    return this.cache.has(buildCacheKey(effect, values))
  }

  async renderPreview(
    effect: EffectDefinition,
    values: EffectParamValues,
    mix: number,
    signal?: AbortSignal,
  ): Promise<EffectPreviewResult> {
    const t0 = performance.now()
    const key = buildCacheKey(effect, values)
    const cached = this.cache.get(key)
    if (cached) {
      // Refresh LRU recency
      this.setCache(key, cached)
      const finalPreview = this.applyMixAndMask(
        this.proxyOriginalPixels,
        cached,
        this.proxyWidth,
        this.proxyHeight,
        mix,
        this.proxySelectionMask,
      )
      return {
        width: this.proxyWidth,
        height: this.proxyHeight,
        originalPixels: this.proxyOriginalPixels,
        filteredPixels: finalPreview,
        durationMs: Math.max(0.2, performance.now() - t0),
        engineUsed: effect.engine,
        fromCache: true,
      }
    }

    let rawFiltered: Uint8ClampedArray
    if (effect.engine === 'local') {
      rawFiltered = runLocalEffect(
        effect.id,
        this.proxyOriginalPixels,
        this.proxyWidth,
        this.proxyHeight,
        toLocalParams(values),
      )
    } else {
      const args = serializeGmicArgs(effect, values)
      rawFiltered = await runGmicFilter({
        pixels: this.proxyOriginalPixels,
        width: this.proxyWidth,
        height: this.proxyHeight,
        command: effect.command ?? '',
        args,
        isPreview: true,
        signal,
      })
    }

    this.setCache(key, rawFiltered)
    const finalPreview = this.applyMixAndMask(
      this.proxyOriginalPixels,
      rawFiltered,
      this.proxyWidth,
      this.proxyHeight,
      mix,
      this.proxySelectionMask,
    )

    return {
      width: this.proxyWidth,
      height: this.proxyHeight,
      originalPixels: this.proxyOriginalPixels,
      filteredPixels: finalPreview,
      durationMs: Math.max(0.5, performance.now() - t0),
      engineUsed: effect.engine,
      fromCache: false,
    }
  }

  async renderFullResolution(
    effect: EffectDefinition,
    values: EffectParamValues,
    mix: number,
    signal?: AbortSignal,
  ): Promise<Uint8ClampedArray> {
    let rawFiltered: Uint8ClampedArray
    if (effect.engine === 'local') {
      rawFiltered = runLocalEffect(
        effect.id,
        this.target.pixels,
        this.target.width,
        this.target.height,
        toLocalParams(values),
      )
    } else {
      const args = serializeGmicArgs(effect, values)
      rawFiltered = await runGmicFilter({
        pixels: this.target.pixels,
        width: this.target.width,
        height: this.target.height,
        command: effect.command ?? '',
        args,
        isPreview: false,
        signal,
      })
    }

    return this.applyMixAndMask(
      this.target.pixels,
      rawFiltered,
      this.target.width,
      this.target.height,
      mix,
      this.target.selectionMask,
    )
  }

  dispose() {
    this.cache.clear()
  }
}
